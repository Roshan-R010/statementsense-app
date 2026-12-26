import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve()
ANALYSER = Path(os.environ.get("ANALYSER_DIR") or HERE.parents[3] / "Analyser")
sys.path[:0] = [str(ANALYSER), str(HERE.parents[1])]
