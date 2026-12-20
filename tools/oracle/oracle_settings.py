"""The original's settings, with a database of the oracle's own: created for a run and dropped after it."""
from config.settings import *  # noqa: F401,F403 - the original's settings, read from ../ContractMgr/code
from config.settings import DATABASES

DATABASES["default"]["TEST"] = {"NAME": "contractmgr2_oracle"}
