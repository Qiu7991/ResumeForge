# SPDX-License-Identifier: Apache-2.0


def numeric_default(value: object) -> float:
    """Check a numeric field in the heterogeneous template registry."""
    assert isinstance(value, (float, int)) and not isinstance(value, bool)
    return float(value)
