package com.chalkandtalk.shared.internal;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * How the client IP is determined ({@code chalkandtalk.http.*}).
 *
 * @param trustedProxies addresses or CIDR ranges of the reverse proxies in front of the API. Empty
 *     (the default) ignores {@code X-Forwarded-For} entirely; otherwise the header is honoured only
 *     on requests whose TCP peer is one of these. An invalid entry fails startup.
 */
@ConfigurationProperties(prefix = "chalkandtalk.http")
public record ClientAddressProperties(@DefaultValue List<String> trustedProxies) {}
