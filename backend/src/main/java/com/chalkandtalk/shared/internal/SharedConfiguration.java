package com.chalkandtalk.shared.internal;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Kernel beans every module may inject. */
@Configuration(proxyBeanMethods = false)
class SharedConfiguration {

  /** The single source of "now", so tests can control time. Always UTC. */
  @Bean
  Clock clock() {
    return Clock.systemUTC();
  }
}
