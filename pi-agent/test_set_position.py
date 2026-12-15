#!/usr/bin/env python3
"""
`setpos`: the operator (or the app, right after the agent restarted) says which
shelf is really at the window. It must correct the agent's position WITHOUT
moving anything, apply an automatic correction only once after start, and never
raise a `fault` (the app reads every fault as "position lost").

Runs on the pure-software SimHardware: no Pi, no motor.
"""

import sys

sys.path.insert(0, ".")
import paternoster_agent as pa  # noqa: E402

_results = []


def check(name, ok, detail=""):
    _results.append((name, ok))
    print("   [%s] %s%s" % ("PASS" if ok else "FAIL", name, ("  (%s)" % detail) if detail and not ok else ""))


def main():
    hw = pa.SimHardware(9, motor_mode="servo")
    events = []
    car = pa.Carousel(hw, 9, events.append)
    try:
        # Never move: record every attempt to energise the motor.
        energised = []
        car._energise = lambda *a, **k: energised.append(a)  # type: ignore[assignment]

        check("fresh agent: position not known", car.position_known is False)
        check("fresh snapshot reports positionKnown false", car.snapshot().get("positionKnown") is False)

        check("auto setpos applies on a fresh agent", car.set_position(3, auto=True) is True)
        check("  shelf is now 3", car.current_shelf == 3, car.current_shelf)
        check("  position now known", car.position_known is True)
        check("  emitted pos 3", {"type": "pos", "shelf": 3} in events, events)
        check("  snapshot says positionKnown", car.snapshot().get("positionKnown") is True)

        check("a second auto setpos is ignored", car.set_position(5, auto=True) is False)
        check("  shelf still 3", car.current_shelf == 3, car.current_shelf)

        check("a manual setpos always applies", car.set_position(7) is True)
        check("  shelf is now 7", car.current_shelf == 7, car.current_shelf)

        car.homed = True
        car._grid_origin = 1234.0
        check("manual setpos on a homed agent applies", car.set_position(8) is True)
        check("  drops homed (home flag would re-sync it back)", car.homed is False)
        check("  re-anchors the pulse grid on the next move", car._grid_origin is None)

        check("shelf wraps to the carousel size", car.set_position(10) is True and car.current_shelf == 1,
              car.current_shelf)

        for bad in (-1, 2.5, True, "3", None):
            check("rejects invalid shelf %r" % (bad,), car.set_position(bad) is False)
        check("  shelf unchanged after invalid input", car.current_shelf == 1, car.current_shelf)

        car.status = "moving"
        n = len(events)
        check("ignored while moving", car.set_position(4) is False)
        check("  shelf unchanged while moving", car.current_shelf == 1, car.current_shelf)
        check("  no event (never a fault) while moving", len(events) == n, events[n:])
        car.status = "idle"

        check("no fault was ever emitted", not any(e.get("type") == "fault" for e in events),
              [e for e in events if e.get("type") == "fault"])
        check("the motor was never energised", energised == [], energised)
    finally:
        car.shutdown()

    failed = [n for n, ok in _results if not ok]
    print("\n%d checks, %d failed" % (len(_results), len(failed)))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
