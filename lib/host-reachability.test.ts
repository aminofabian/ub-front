import { afterEach, describe, expect, it } from "bun:test";

import {
  __probeHostForTests,
  __resetHostReachabilityForTests,
  isHostReachable,
  isRemoteDesktopClient,
  markHostAnswered,
  reportHostMiss,
  subscribeHostReachability,
} from "@/lib/host-reachability";

afterEach(() => {
  __resetHostReachabilityForTests();
});

/** A probe that answers from a script, then keeps repeating the last answer. */
function scriptedProbe(answers: Array<boolean | Error>) {
  let calls = 0;
  const probe = async () => {
    const answer = answers[Math.min(calls, answers.length - 1)];
    calls += 1;
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  };
  return { probe, calls: () => calls };
}

describe("host reachability", () => {
  it("does nothing outside a LAN till", async () => {
    const { probe, calls } = scriptedProbe([false]);
    __resetHostReachabilityForTests(probe);
    expect(isRemoteDesktopClient()).toBe(false);
    const seen: boolean[] = [];
    const unsubscribe = subscribeHostReachability((r) => seen.push(r));
    await Promise.resolve();
    expect(calls()).toBe(0);
    expect(isHostReachable()).toBe(true);
    expect(seen).toEqual([]);
    unsubscribe();
  });

  it("needs two misses in a row before calling the host unreachable", async () => {
    const { probe } = scriptedProbe([false, false]);
    __resetHostReachabilityForTests(probe, { remote: true });
    const seen: boolean[] = [];
    const unsubscribe = subscribeHostReachability((r) => seen.push(r));

    await __probeHostForTests(); // the probe started by subscribing: 1 miss
    expect(isHostReachable()).toBe(true);
    expect(seen).toEqual([]);

    await __probeHostForTests(); // 2 misses
    expect(isHostReachable()).toBe(false);
    expect(seen).toEqual([false]);
    unsubscribe();
  });

  it("comes back after a single answer", async () => {
    const { probe } = scriptedProbe([false, false, true]);
    __resetHostReachabilityForTests(probe, { remote: true });
    const seen: boolean[] = [];
    const unsubscribe = subscribeHostReachability((r) => seen.push(r));
    await __probeHostForTests();
    await __probeHostForTests();
    await __probeHostForTests();
    expect(isHostReachable()).toBe(true);
    expect(seen).toEqual([false, true]);
    unsubscribe();
  });

  it("a miss between answers does not flip the state", async () => {
    const { probe } = scriptedProbe([true, false, true]);
    __resetHostReachabilityForTests(probe, { remote: true });
    const seen: boolean[] = [];
    const unsubscribe = subscribeHostReachability((r) => seen.push(r));
    await __probeHostForTests();
    await __probeHostForTests();
    await __probeHostForTests();
    expect(isHostReachable()).toBe(true);
    expect(seen).toEqual([]);
    unsubscribe();
  });

  it("counts a throwing probe as a miss", async () => {
    const { probe } = scriptedProbe([new Error("boom")]);
    __resetHostReachabilityForTests(probe, { remote: true });
    const unsubscribe = subscribeHostReachability(() => undefined);
    await __probeHostForTests();
    await __probeHostForTests();
    expect(isHostReachable()).toBe(false);
    unsubscribe();
  });

  it("a successful API request marks the host reachable without probing", async () => {
    const { probe, calls } = scriptedProbe([false]);
    __resetHostReachabilityForTests(probe, { remote: true });
    const seen: boolean[] = [];
    const unsubscribe = subscribeHostReachability((r) => seen.push(r));
    await __probeHostForTests();
    await __probeHostForTests();
    expect(isHostReachable()).toBe(false);
    const before = calls();

    markHostAnswered();
    expect(isHostReachable()).toBe(true);
    expect(seen).toEqual([false, true]);
    expect(calls()).toBe(before);
    unsubscribe();
  });

  it("a failed request plus one failed probe is enough to call the host down", async () => {
    const { probe } = scriptedProbe([false]);
    __resetHostReachabilityForTests(probe, { remote: true });
    expect(await reportHostMiss()).toBe(false);
    expect(isHostReachable()).toBe(false);
  });

  it("a failed request is forgiven when the probe answers", async () => {
    const { probe } = scriptedProbe([true]);
    __resetHostReachabilityForTests(probe, { remote: true });
    expect(await reportHostMiss()).toBe(true);
    expect(isHostReachable()).toBe(true);
  });

  it("a success clears a stale 'down' even with nobody subscribed", async () => {
    const { probe } = scriptedProbe([false]);
    __resetHostReachabilityForTests(probe, { remote: true });
    await reportHostMiss();
    expect(isHostReachable()).toBe(false);
    markHostAnswered();
    expect(isHostReachable()).toBe(true);
  });

  it("reportHostMiss is a no-op outside a LAN till", async () => {
    const { probe, calls } = scriptedProbe([false]);
    __resetHostReachabilityForTests(probe);
    expect(await reportHostMiss()).toBe(true);
    expect(calls()).toBe(0);
  });

  it("shares one in-flight probe between callers", async () => {
    let resolve: (ok: boolean) => void = () => undefined;
    let calls = 0;
    const probe = () => {
      calls += 1;
      return new Promise<boolean>((r) => {
        resolve = r;
      });
    };
    __resetHostReachabilityForTests(probe, { remote: true });
    const unsubscribe = subscribeHostReachability(() => undefined);
    const a = __probeHostForTests();
    const b = __probeHostForTests();
    expect(calls).toBe(1);
    resolve(true);
    await Promise.all([a, b]);
    unsubscribe();
  });
});
