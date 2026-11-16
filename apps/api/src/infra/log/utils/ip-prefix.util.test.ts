import { expect, it } from "vite-plus/test";

import { getIpPrefix } from "./ip-prefix.util.ts";

it("reduces IPv4 addresses to /24 and IPv6 addresses to /48", () => {
  const cases = [
    ["203.0.113.57", "203.0.113.0/24"],
    ["0.0.0.0", "0.0.0.0/24"],
    ["2001:0db8:1234:5678:9abc:def0:1234:5678", "2001:db8:1234::/48"],
    ["2001:DB8:1234::5", "2001:db8:1234::/48"],
    ["2001:db8::5", "2001:db8::/48"],
    ["::1", "::/48"],
    ["::ffff:198.51.100.7", "198.51.100.0/24"],
    ["::ffff:c633:6407", "198.51.100.0/24"],
  ];
  expect(cases).toHaveLength(8);
  for (const [value, prefix] of cases) {
    expect(getIpPrefix(value)).toBe(prefix);
  }
});

it("returns undefined for values that are not one IP address", () => {
  const cases = [
    undefined,
    "",
    "unknown",
    "203.0.113",
    "203.0.113.256",
    "203.0.113.57:443",
    "[2001:db8::5]",
    "[2001:db8::5]:443",
    "fe80::1%eth0",
    "2001:db8::5::1",
    "2001:db8:1:2:3:4:5:6:7",
    "203.0.113.57, 198.51.100.7",
    "0x7f.1",
  ];
  expect(cases).toHaveLength(13);
  for (const value of cases) {
    expect(getIpPrefix(value)).toBeUndefined();
  }
});
