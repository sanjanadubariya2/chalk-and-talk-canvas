package com.chalkandtalk.shared.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class ClientAddressesTest {

  private static MockHttpServletRequest request(String peer, String... forwardedFor) {
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.setRemoteAddr(peer);
    for (String header : forwardedFor) {
      request.addHeader(ClientAddresses.FORWARDED_FOR, header);
    }
    return request;
  }

  @Test
  void byDefaultTheHeaderIsIgnored() {
    ClientAddresses direct = ClientAddresses.direct();

    assertThat(direct.trustsProxies()).isFalse();
    assertThat(direct.resolve(request("192.0.2.10", "203.0.113.5"))).isEqualTo("192.0.2.10");
    assertThat(direct.resolve(request("192.0.2.10"))).isEqualTo("192.0.2.10");
  }

  @Test
  void theHeaderIsIgnoredFromAnUntrustedPeer() {
    ClientAddresses addresses = new ClientAddresses(List.of("192.0.2.10"));

    assertThat(addresses.resolve(request("198.51.100.7", "203.0.113.5"))).isEqualTo("198.51.100.7");
  }

  @Test
  void aTrustedProxyForwardsTheClient() {
    ClientAddresses addresses = new ClientAddresses(List.of("192.0.2.10"));

    assertThat(addresses.resolve(request("192.0.2.10", "203.0.113.5"))).isEqualTo("203.0.113.5");
    // Without a header, the proxy itself is the client.
    assertThat(addresses.resolve(request("192.0.2.10"))).isEqualTo("192.0.2.10");
  }

  @Test
  void theRightmostUntrustedEntryWinsSoClientsCannotPrependAnAddress() {
    ClientAddresses addresses = new ClientAddresses(List.of("192.0.2.10", "10.0.0.0/8"));

    // The client sent "1.1.1.1"; the edge proxy appended the real peer; an inner proxy appended
    // the edge proxy.
    assertThat(addresses.resolve(request("192.0.2.10", "1.1.1.1, 203.0.113.5, 10.1.2.3")))
        .isEqualTo("203.0.113.5");
    // The same chain split over several header lines.
    assertThat(addresses.resolve(request("192.0.2.10", "1.1.1.1", "203.0.113.5, 10.1.2.3")))
        .isEqualTo("203.0.113.5");
    // Every hop is a trusted proxy: the leftmost one is as far as anything is known.
    assertThat(addresses.resolve(request("192.0.2.10", "10.9.9.9, 10.1.2.3")))
        .isEqualTo("10.9.9.9");
  }

  @Test
  void aMalformedEntryStopsTheWalkAtTheLastTrustedHop() {
    ClientAddresses addresses = new ClientAddresses(List.of("192.0.2.10", "10.0.0.0/8"));

    assertThat(addresses.resolve(request("192.0.2.10", "203.0.113.5, not-an-ip, 10.1.2.3")))
        .isEqualTo("10.1.2.3");
    assertThat(addresses.resolve(request("192.0.2.10", "unknown"))).isEqualTo("192.0.2.10");
    // Host names are never looked up.
    assertThat(addresses.resolve(request("192.0.2.10", "localhost"))).isEqualTo("192.0.2.10");
    assertThat(addresses.resolve(request("192.0.2.10", "203.0.113.5:4711")))
        .isEqualTo("192.0.2.10");
  }

  @Test
  void matchesCidrRangesForIpv4AndIpv6() {
    ClientAddresses addresses = new ClientAddresses(List.of("198.51.100.0/25", "2001:db8::/32"));

    assertThat(addresses.resolve(request("198.51.100.127", "203.0.113.5")))
        .isEqualTo("203.0.113.5");
    assertThat(addresses.resolve(request("198.51.100.128", "203.0.113.5")))
        .isEqualTo("198.51.100.128");
    assertThat(addresses.resolve(request("2001:db8:0:0:0:0:0:1", "2001:db9::7")))
        .isEqualTo("2001:db9:0:0:0:0:0:7");
    assertThat(addresses.resolve(request("2001:db9:0:0:0:0:0:1", "203.0.113.5")))
        .isEqualTo("2001:db9:0:0:0:0:0:1");
  }

  @Test
  void invalidConfigurationFailsFast() {
    for (String entry :
        List.of("proxy.example", "10.0.0.0/33", "10.0.0.0/x", "::/129", "300.1.1.1")) {
      assertThatThrownBy(() -> new ClientAddresses(List.of(entry)))
          .as(entry)
          .isInstanceOf(IllegalArgumentException.class);
    }
    assertThat(new ClientAddresses(List.of(" ", "")).trustsProxies()).isFalse();
  }
}
