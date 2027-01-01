"""Claude, asked by the worker for the process that opens strangers' files: that one never holds our key.

It sends its question as one line of JSON and gets one line back. Only the questions Analyser really asks are passed on,
and the money is counted here, so a process that was taken over cannot spend more than the day's limit.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import shutil
from pathlib import Path
from types import SimpleNamespace

log = logging.getLogger("cloud_worker")
MOST_QUESTIONS = 40  # for one report of up to 6 files
LONGEST_LINE = 1_000_000


class Asking:
    """In the box: the parts of Anthropic's client that Analyser uses."""

    def __init__(self, answers, questions):
        self.answers, self.questions = answers, questions
        self.messages = SimpleNamespace(create=self.create)
        self.beta = SimpleNamespace(messages=self.messages)

    def create(self, **ask):
        self.questions.write(json.dumps(ask).encode() + b"\n")
        self.questions.flush()
        got = json.loads(self.answers.readline())
        if "stop" not in got:
            raise RuntimeError("no answer")
        return SimpleNamespace(stop_reason=got["stop"], content=[SimpleNamespace(type="text", text=t) for t in got["text"]],
                               usage=SimpleNamespace(input_tokens=got["in"], output_tokens=got["out"]))


def known(ask: dict) -> bool:
    """One of the questions in layout_ai.py, word for word. Only the hidden page in it is the customer's."""
    from analyser import layout_ai as ai
    schema = {ai.SYSTEM: ai.SCHEMA, ai.REPAIR_SYSTEM: ai.REPAIR_SCHEMA, ai.OPENING_SYSTEM: ai.OPENING_SCHEMA}.get(ask["system"])
    text, most = ask["messages"][0]["content"], ask["max_tokens"]
    return schema is not None and type(text) is str and type(most) is int and 0 < most <= 16000 and ask == {
        "model": ai.DEFAULT_MODEL, "max_tokens": most, "betas": ["server-side-fallback-2026-07-01"], "fallbacks": "default",
        "system": ask["system"], "output_config": {"effort": "medium", "format": {"type": "json_schema", "schema": schema}},
        "messages": [{"role": "user", "content": text}]}


def known_fix(ask: dict) -> bool:
    """A question of the self-fix (selffix.py), word for word: one page, or the page, an answer and what is still off."""
    from analyser import selffix
    from analyser.selffix_ask import MAX_OUT, WAIT_SECONDS
    model, wait, said = ask["model"], ask["timeout"], ask["messages"]
    return (type(model) is str and model in MAX_OUT and type(ask["max_tokens"]) is int and type(wait) in (int, float)
            and 0 < wait <= WAIT_SECONDS and type(said) is list and len(said) in (1, 3) and all(type(m["content"]) is str for m in said)
            and ask == {"model": model, "max_tokens": MAX_OUT[model], "system": selffix.SYSTEM, "timeout": wait,
                        "messages": [{"role": r, "content": m["content"]} for r, m in zip(("user", "assistant", "user"), said, strict=False)],
                        "output_config": {"effort": "medium", "format": {"type": "json_schema", "schema": selffix.SCHEMA}}})


class Claude:
    """In the worker, for one report."""

    def __init__(self, paise_left: float, client=None):
        self.left, self.client = paise_left, client
        self.questions, self.rupees = 0, 0.0
        self.fix_rupees, self.codes = 0.0, {}  # the self-fix has a limit of its own. Its answers, by fingerprint

    @property
    def paise(self) -> int:
        return int(self.rupees * 100) + 1 if self.rupees else 0

    def serve(self, questions, answers) -> None:
        """Until the other side closes."""
        try:
            while (line := questions.readline(LONGEST_LINE)).endswith(b"\n"):
                answers.write(json.dumps(self.answer(line)).encode() + b"\n")
                answers.flush()
        except (OSError, ValueError):  # it was stopped
            pass

    def answer(self, line: bytes) -> dict:
        self.questions += 1
        try:
            ask = json.loads(line)
            fix = "betas" not in ask
            if self.questions > MOST_QUESTIONS or self.paise >= self.left or not (known_fix(ask) if fix else known(ask)):
                log.warning("a question to Claude was refused")
                return {}
            if fix:
                return self.fix(ask)
            got = self.ask(ask)
            from analyser.selffix_ask import price
            self.rupees += price(ask["model"], got.usage.input_tokens or 0, got.usage.output_tokens or 0)
            return self.told(got)
        except Exception as e:  # noqa: BLE001 - no credit, no network, a strange question: the reading goes on without Claude
            log.warning("Claude did not answer: %s", type(e).__name__)
            return {}

    @staticmethod
    def told(got) -> dict:
        return {"stop": got.stop_reason, "text": [b.text for b in got.content if b.type == "text"],
                "in": got.usage.input_tokens or 0, "out": got.usage.output_tokens or 0}

    def fix(self, ask: dict) -> dict:
        """Asked only when even its worst price fits, like selffix_ask.Purse in the box, whose word we do not take."""
        from analyser.selffix_ask import TOTAL_INR, price
        size = len(ask["system"].encode()) + sum(len(m["content"].encode()) for m in ask["messages"])
        cost = worst = price(ask["model"], size // 2, ask["max_tokens"])
        if self.fix_rupees + worst > TOTAL_INR or (self.rupees + worst) * 100 > self.left:
            log.info("self-fix: the money is used up")
            return {}
        try:
            got = self.ask(ask)
            cost = price(ask["model"], got.usage.input_tokens or 0, got.usage.output_tokens or 0)
        except Exception as e:
            if getattr(e, "status_code", None):  # Anthropic answered with an error: not charged
                cost = 0.0
            raise
        finally:
            self.fix_rupees += cost
            self.rupees += cost
        told = self.told(got)
        try:
            code = json.loads(told["text"][0])["code"]
            self.codes[hashlib.sha256(code.encode()).hexdigest()[:16]] = code
        except (ValueError, LookupError, TypeError, AttributeError):  # half an answer
            pass
        return told

    def give_codes(self, folder: Path) -> None:
        """What worked for others, into the box: tried first, free. Code holds nothing of a statement."""
        from analyser import claude_memory
        (folder / "fixes").mkdir(parents=True)
        for file in claude_memory.fixes():
            shutil.copy2(file, folder / "fixes")  # with its date: the newest is tried first

    def keep_codes(self, folder: Path) -> None:
        """Those the box says worked. Only what Claude wrote in this report: the box gives us a name, never code."""
        from analyser import claude_memory
        for name, code in self.codes.items():
            if os.path.lexists(folder / "fixes" / f"{name}.txt"):
                claude_memory.keep_fix(code)

    def ask(self, ask: dict):
        if self.client is None:
            import anthropic
            from analyser.claude_memory import remembering
            self.client = remembering(anthropic.Anthropic(max_retries=2, timeout=120.0))
        if "betas" in ask:
            return self.client.beta.messages.create(**ask)
        return self.client.with_options(max_retries=0).messages.create(**ask)  # Analyser asks again itself, and counts it
