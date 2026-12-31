"""Claude, asked by the worker for the process that opens strangers' files: that one never holds our key.

It sends its question as one line of JSON and gets one line back. Only the questions Analyser really asks are passed on,
and the money is counted here, so a process that was taken over cannot spend more than the day's limit.
"""
from __future__ import annotations

import json
import logging
from types import SimpleNamespace

log = logging.getLogger("cloud_worker")
MOST_QUESTIONS = 40  # for one report of up to 6 files
LONGEST_LINE = 1_000_000


class Asking:
    """In the box: the part of Anthropic's client that Analyser uses."""

    def __init__(self, answers, questions):
        self.answers, self.questions = answers, questions
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.create))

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


class Claude:
    """In the worker, for one report."""

    def __init__(self, paise_left: float, client=None):
        self.left, self.client = paise_left, client
        self.questions, self.rupees = 0, 0.0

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
            if self.questions > MOST_QUESTIONS or self.paise >= self.left or not known(ask):
                log.warning("a question to Claude was refused")
                return {}
            got = self.ask(ask)
            from analyser.selffix_ask import price
            self.rupees += price(ask["model"], got.usage.input_tokens or 0, got.usage.output_tokens or 0)
            return {"stop": got.stop_reason, "text": [b.text for b in got.content if b.type == "text"],
                    "in": got.usage.input_tokens or 0, "out": got.usage.output_tokens or 0}
        except Exception as e:  # noqa: BLE001 - no credit, no network, a strange question: the reading goes on without Claude
            log.warning("Claude did not answer: %s", type(e).__name__)
            return {}

    def ask(self, ask: dict):
        if self.client is None:
            import anthropic
            from analyser.claude_memory import remembering
            self.client = remembering(anthropic.Anthropic(max_retries=2, timeout=120.0))
        return self.client.beta.messages.create(**ask)
