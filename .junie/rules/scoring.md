# Puzzle and score invariants

- Accept every legal capture. Use the minimum solution length for the roll, regardless of path order.
- Award three points for a shortest capture, one less per extra move, with a minimum of one.
- An exhausted attempt without a capture scores zero. A miss and a capture each advance the wave once.
- Time ends a round at 60 seconds. An unfinished puzzle at the buzzer is not a miss.
- Keep server replay consistent with the client. A score change requires tests on both sides.
