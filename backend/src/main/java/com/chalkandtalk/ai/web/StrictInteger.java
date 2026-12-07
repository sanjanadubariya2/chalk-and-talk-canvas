package com.chalkandtalk.ai.web;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.deser.std.StdDeserializer;

/**
 * Accepts only a JSON integer (API section 8, A3-T7 review): {@code 2.5} and {@code "2"} are
 * rejected instead of being coerced, so they fail as {@code 400 VALIDATION_FAILED} with the field.
 */
final class StrictInteger extends StdDeserializer<Integer> {

  StrictInteger() {
    super(Integer.class);
  }

  @Override
  public Integer deserialize(JsonParser parser, DeserializationContext context) {
    if (parser.currentToken() != JsonToken.VALUE_NUMBER_INT) {
      return (Integer) context.reportInputMismatch(this, "must be an integer");
    }
    return parser.getIntValue();
  }
}
