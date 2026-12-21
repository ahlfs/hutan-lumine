"""Make pipeline modules importable when pytest runs from tools/asset_pipeline."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
