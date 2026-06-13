"""Pytest-Konfiguration: macht das ``app``-Paket importierbar."""

import sys
from pathlib import Path

# backend/ in den Pfad aufnehmen, damit `import app...` funktioniert.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
