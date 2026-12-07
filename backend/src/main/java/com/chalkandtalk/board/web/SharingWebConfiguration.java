package com.chalkandtalk.board.web;

import com.chalkandtalk.board.internal.SharingProperties;
import com.chalkandtalk.shared.api.ClientAddresses;
import java.time.Clock;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerExceptionResolver;

/** Registers {@link SharedResponseFilter} for {@code /api/v1/shared/*}. */
@Configuration(proxyBeanMethods = false)
class SharingWebConfiguration {

  /** Just before Spring Security's filter chain (order -100), after the request-ID filter. */
  static final int FILTER_ORDER = -101;

  @Bean
  FilterRegistrationBean<SharedResponseFilter> sharedResponseFilter(
      SharingProperties properties,
      Clock clock,
      ClientAddresses clientAddresses,
      @Qualifier("handlerExceptionResolver") HandlerExceptionResolver exceptionResolver) {
    FilterRegistrationBean<SharedResponseFilter> registration =
        new FilterRegistrationBean<>(
            new SharedResponseFilter(properties, clock, clientAddresses, exceptionResolver));
    registration.addUrlPatterns(SharedBoardController.BASE_PATH + "/*");
    registration.setOrder(FILTER_ORDER);
    return registration;
  }
}
