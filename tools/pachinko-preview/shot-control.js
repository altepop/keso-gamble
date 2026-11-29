// Keep the firing cadence in physics ticks, independent of display refresh.
export function createShotControl(world, {stepUs}, intervalUs = 600000) {
  const interval = Math.max(1, Math.ceil(intervalUs / stepUs));
  let untilShot = 0;

  function start(route, power) {
    if (untilShot) return false;
    untilShot = interval;
    world.launch(route, power);
    return true;
  }

  function advance(ticks, route, power) {
    while (untilShot && ticks >= untilShot) {
      world.advance(untilShot);
      ticks -= untilShot;
      world.launch(route, power);
      untilShot = interval;
    }
    if (untilShot) untilShot -= ticks;
    if (ticks) world.advance(ticks);
  }

  return {
    get firing() { return untilShot > 0; },
    start,
    stop() { untilShot = 0; },
    advance,
  };
}
