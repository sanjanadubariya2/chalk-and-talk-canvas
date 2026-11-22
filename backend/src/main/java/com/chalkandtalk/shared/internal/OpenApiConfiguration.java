package com.chalkandtalk.shared.internal;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Metadata of the exported OpenAPI document (ADR-003). */
@Configuration(proxyBeanMethods = false)
class OpenApiConfiguration {

  @Bean
  OpenAPI chalkAndTalkOpenApi() {
    return new OpenAPI()
        .info(
            new Info()
                .title("Chalk-and-Talk Canvas API")
                .version("v1")
                .description(
                    "Generated from the backend by springdoc. The approval source is"
                        + " docs/api-contracts/initial-api-contracts.md."));
  }
}
