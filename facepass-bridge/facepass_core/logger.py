"""Stand-alone logger shim for isolated NITEK Facepass Bridge."""

import logging

logger = logging.getLogger("nitek.facepass_bridge")
if not logger.handlers:
    handler = logging.StreamHandler()
    formatter = logging.Formatter("[%(asctime)s] [%(levelname)s] [facepass-bridge] %(message)s")
    handler.setFormatter(formatter)
    logger.addHandler(handler)
logger.setLevel(logging.INFO)
