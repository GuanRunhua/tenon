const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV6_CHARACTERS = /^[\da-f:.]+$/i;

// Keeps the first three octets of a valid IPv4 address.
function toIpv4Prefix(octets: number[]) {
  return octets.every((octet) => octet <= 255) ? `${octets.slice(0, 3).join(".")}.0/24` : undefined;
}

// The URL parser validates IPv6 text and writes it in canonical compressed form.
function toCanonicalIpv6(value: string) {
  return URL.canParse(`http://[${value}]`)
    ? new URL(`http://[${value}]`).hostname.slice(1, -1)
    : undefined;
}

// Logs keep a client's network, /24 for IPv4 and /48 for IPv6, never the full address.
export function getIpPrefix(value: string | undefined) {
  const ipv4 = value?.match(IPV4_PATTERN);
  if (ipv4) {
    return toIpv4Prefix(ipv4.slice(1).map(Number));
  }
  // The character check keeps brackets, ports and zone IDs away from the URL parser.
  const ipv6 = value && IPV6_CHARACTERS.test(value) ? toCanonicalIpv6(value) : undefined;
  if (ipv6 === undefined) {
    return undefined;
  }
  // Canonical groups are lowercase hex without leading zeros; expand :: to all eight.
  const [head = "", tail = ""] = ipv6.split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  const groups = [
    ...headGroups,
    ...Array<string>(8 - headGroups.length - tailGroups.length).fill("0"),
    ...tailGroups,
  ];
  // An IPv4-mapped address (::ffff:a.b.c.d) is an IPv4 client.
  if (groups.slice(0, 5).every((group) => group === "0") && groups[5] === "ffff") {
    const [high = 0, low = 0] = groups.slice(6).map((group) => Number.parseInt(group, 16));
    return toIpv4Prefix([high >> 8, high & 0xff, low >> 8]);
  }
  return `${toCanonicalIpv6(`${groups.slice(0, 3).join(":")}::`)}/48`;
}
