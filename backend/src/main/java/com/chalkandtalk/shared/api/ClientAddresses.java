package com.chalkandtalk.shared.api;

import jakarta.servlet.http.HttpServletRequest;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Works out the client IP address that per-IP rate limits key on.
 *
 * <p>By default (no trusted proxies) it is the TCP peer address, and {@code X-Forwarded-For} is
 * ignored, because any client can send that header. Behind a reverse proxy or load balancer, list
 * the proxies' addresses or CIDR ranges ({@code TRUSTED_PROXIES}). Then, only when the peer is a
 * trusted proxy, {@code X-Forwarded-For} is read from right to left, skipping trusted proxies, and
 * the first address that is not one is the client. A malformed entry stops the walk at the last
 * trusted hop, so a client cannot inject an arbitrary address in front of the proxy's own entry.
 *
 * <p>Addresses are parsed as literals only; nothing here ever triggers a DNS lookup.
 */
public final class ClientAddresses {

  /** The standard forwarding header appended to by each proxy. */
  public static final String FORWARDED_FOR = "X-Forwarded-For";

  private static final Pattern IPV4 =
      Pattern.compile(
          "^(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)(\\.(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)){3}$");
  private static final Pattern IPV6_CHARS = Pattern.compile("^[0-9A-Fa-f:.]+$");

  /** At most this many {@code X-Forwarded-For} entries are examined. */
  static final int MAX_HOPS = 20;

  private final List<Cidr> trustedProxies;

  /**
   * @param trustedProxies IP addresses or CIDR ranges ({@code 10.0.0.0/8}, {@code fd00::/8}); empty
   *     to ignore forwarding headers
   * @throws IllegalArgumentException if an entry is not an IP literal or a valid CIDR range
   */
  public ClientAddresses(Collection<String> trustedProxies) {
    this.trustedProxies =
        trustedProxies.stream()
            .map(String::strip)
            .filter(s -> !s.isEmpty())
            .map(Cidr::parse)
            .toList();
  }

  /** Ignores forwarding headers: the client is always the TCP peer. */
  public static ClientAddresses direct() {
    return new ClientAddresses(Collections.emptyList());
  }

  /** Whether any proxy is trusted, that is, whether forwarding headers can ever be used. */
  public boolean trustsProxies() {
    return !trustedProxies.isEmpty();
  }

  /** The client address of {@code request}. */
  public String resolve(HttpServletRequest request) {
    String peer = request.getRemoteAddr();
    if (trustedProxies.isEmpty() || !isTrusted(parse(peer))) {
      return peer;
    }
    List<String> hops = forwardedFor(request);
    String client = peer;
    for (int i = hops.size() - 1; i >= 0 && hops.size() - i <= MAX_HOPS; i--) {
      InetAddress hop = parse(hops.get(i));
      if (hop == null) {
        break; // malformed: do not trust anything to its left
      }
      client = hop.getHostAddress();
      if (!isTrusted(hop)) {
        break;
      }
    }
    return client;
  }

  private static List<String> forwardedFor(HttpServletRequest request) {
    List<String> hops = new ArrayList<>();
    for (String header : Collections.list(request.getHeaders(FORWARDED_FOR))) {
      for (String entry : header.split(",")) {
        hops.add(entry.strip());
      }
    }
    return hops;
  }

  private boolean isTrusted(InetAddress address) {
    if (address == null) {
      return false;
    }
    for (Cidr range : trustedProxies) {
      if (range.contains(address)) {
        return true;
      }
    }
    return false;
  }

  /** Parses an IPv4 or IPv6 literal, or returns {@code null}. Never resolves a host name. */
  static InetAddress parse(String literal) {
    if (literal == null || literal.isEmpty() || literal.length() > 45) {
      return null;
    }
    boolean ipv4 = IPV4.matcher(literal).matches();
    boolean ipv6 = !ipv4 && literal.indexOf(':') >= 0 && IPV6_CHARS.matcher(literal).matches();
    if (!ipv4 && !ipv6) {
      return null;
    }
    try {
      // A literal of this shape is parsed, not looked up.
      return InetAddress.getByName(literal);
    } catch (UnknownHostException e) {
      return null;
    }
  }

  /** An address range: an address plus a prefix length. */
  private record Cidr(byte[] network, int prefixLength) {

    static Cidr parse(String spec) {
      int slash = spec.indexOf('/');
      String address = slash < 0 ? spec : spec.substring(0, slash);
      InetAddress parsed = ClientAddresses.parse(address);
      if (parsed == null) {
        throw new IllegalArgumentException("Invalid trusted proxy address: " + spec);
      }
      byte[] bytes = parsed.getAddress();
      int maxPrefix = bytes.length * 8;
      int prefix;
      try {
        prefix = slash < 0 ? maxPrefix : Integer.parseInt(spec.substring(slash + 1));
      } catch (NumberFormatException e) {
        throw new IllegalArgumentException("Invalid trusted proxy range: " + spec, e);
      }
      if (prefix < 0 || prefix > maxPrefix) {
        throw new IllegalArgumentException("Invalid trusted proxy range: " + spec);
      }
      return new Cidr(bytes, prefix);
    }

    boolean contains(InetAddress address) {
      byte[] candidate = address.getAddress();
      if (candidate.length != network.length) {
        return false; // IPv4 ranges never match IPv6 peers, and vice versa
      }
      int fullBytes = prefixLength / 8;
      for (int i = 0; i < fullBytes; i++) {
        if (candidate[i] != network[i]) {
          return false;
        }
      }
      int remainingBits = prefixLength % 8;
      if (remainingBits == 0) {
        return true;
      }
      int mask = (0xFF << (8 - remainingBits)) & 0xFF;
      return (candidate[fullBytes] & mask) == (network[fullBytes] & mask);
    }
  }
}
