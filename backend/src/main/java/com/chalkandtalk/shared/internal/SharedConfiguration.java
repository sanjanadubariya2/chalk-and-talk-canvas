package com.chalkandtalk.shared.internal;

import com.chalkandtalk.shared.api.ClientAddresses;
import java.time.Clock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Kernel beans every module may inject. */
@Configuration(proxyBeanMethods = false)
class SharedConfiguration {

  private static final Logger log = LoggerFactory.getLogger(SharedConfiguration.class);

  /** The single source of "now", so tests can control time. Always UTC. */
  @Bean
  Clock clock() {
    return Clock.systemUTC();
  }

  /** Which client IP per-IP rate limits see; see {@link ClientAddressProperties}. */
  @Bean
  ClientAddresses clientAddresses(ClientAddressProperties properties) {
    ClientAddresses addresses = new ClientAddresses(properties.trustedProxies());
    if (addresses.trustsProxies()) {
      log.info(
          "Trusting X-Forwarded-For from {} proxy address range(s)",
          properties.trustedProxies().size());
    }
    return addresses;
  }
}
