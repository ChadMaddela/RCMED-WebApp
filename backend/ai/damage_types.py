"""
Damage-type normalization
==========================
Every inference engine (yolov11, yolov8seg, and whatever gets added next)
embeds its own class names in the .pt weights, and each model's author is
free to name/case/format them differently -- "Pothole", "potholes",
"Alligator Cracks", "alligator_crack", etc. The rest of the app (the
RoadDamage DB check constraint, the dashboard/map/report filters, the
frontend's own damage-type grouping) only understands the fixed vocabulary
in RoadDamage.DAMAGE_TYPES: pothole / crack / alligator-crack / pumping /
depression.

normalize_damage_type() is the single place that bridges the two. It matches
by keyword-containment rather than exact string equality so that new models
with slightly different label text keep working without code changes --
only add an entry here when a new model introduces a genuinely new keyword.
"""

import logging
import re

logger = logging.getLogger(__name__)

# Checked in order -- more specific keywords (e.g. "alligator") must come
# before more general ones they overlap with (e.g. "crack") so
# "Alligator Cracks" resolves to 'alligator-crack', not 'crack'.
DAMAGE_TYPE_KEYWORDS = [
    ('pothole', 'pothole'),
    ('alligator', 'alligator-crack'),
    ('crack', 'crack'),
    ('pumping', 'pumping'),
    ('depression', 'depression'),
]

DEFAULT_DAMAGE_TYPE = 'crack'


def normalize_damage_type(raw_label: str) -> str:
    """
    Maps a raw model class name onto one of RoadDamage.DAMAGE_TYPES.

    Matches on keyword containment (case-insensitive) so new models can
    introduce their own label text -- "Longitudinal Cracking",
    "crack_transverse", "CRACK-ALLIGATOR" -- without breaking. A label that
    contains both an appended keyword (e.g. "Pumping and Depression") always
    resolves to whichever keyword appears first in DAMAGE_TYPE_KEYWORDS.

    Falls back to DEFAULT_DAMAGE_TYPE (logged) for anything unrecognized so
    one unexpected label from a newly plugged-in model can't roll back the
    whole detection batch's transaction.
    """
    key = raw_label.lower()
    for keyword, canonical in DAMAGE_TYPE_KEYWORDS:
        if keyword in key:
            return canonical

    logger.warning(
        f"Unrecognized damage_type label '{raw_label}' -- no known keyword matched. "
        f"Defaulting to '{DEFAULT_DAMAGE_TYPE}'. If this came from a new model, "
        f"add its keyword to DAMAGE_TYPE_KEYWORDS in ai/damage_types.py."
    )
    return DEFAULT_DAMAGE_TYPE
