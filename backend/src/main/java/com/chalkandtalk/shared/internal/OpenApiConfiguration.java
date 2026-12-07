package com.chalkandtalk.shared.internal;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springdoc.core.customizers.OpenApiCustomizer;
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

  /** Lists every response property as required (CR-A1-9); see {@link RequiredResponseFields}. */
  @Bean
  OpenApiCustomizer requiredResponseFields() {
    return new RequiredResponseFields();
  }

  /**
   * Makes nullable {@code $ref} properties {@code oneOf [ref, null]}; see {@link
   * NullableReferences}.
   */
  @Bean
  OpenApiCustomizer nullableReferences() {
    return new NullableReferences();
  }
}
