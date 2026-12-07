package com.chalkandtalk.shared.internal;

import com.chalkandtalk.shared.api.SpaPaths;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.RouterFunctions;
import org.springframework.web.servlet.function.ServerResponse;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Serves the built web app from {@code chalkandtalk.spa.root} (system architecture, "Single-image
 * deployment"), only when that property is set.
 *
 * <ul>
 *   <li>{@code /assets/**} holds Vite's content-hashed files: cached for a year, {@code immutable}.
 *   <li>Other files in the root are served with {@code no-store}; so is {@code index.html}, which
 *       is never cached, so a deployment takes effect on the next navigation.
 *   <li>{@code /} is {@code index.html}, served explicitly (a resource handler never sees an empty
 *       path).
 *   <li>A web-app path with no file extension that matches no file is an app route and gets {@code
 *       index.html}. A missing file (a path with an extension) is {@code 404}, never {@code
 *       index.html}. Paths under {@code /api}, {@code /actuator} and {@code /v3} are never served
 *       from here, so unknown API paths stay {@code 404} problem+json.
 *   <li>Web-app responses carry {@code Content-Security-Policy} ({@code
 *       chalkandtalk.spa.content-security-policy}); Spring Security adds {@code
 *       X-Content-Type-Options: nosniff}, {@code X-Frame-Options: DENY} and {@code Referrer-Policy:
 *       no-referrer} to every response (SecurityConfiguration).
 * </ul>
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnExpression("!'${chalkandtalk.spa.root:}'.isBlank()")
class SpaConfiguration implements WebMvcConfigurer {

  static final CacheControl HASHED_ASSETS =
      CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable();
  static final CacheControl NOT_CACHED = CacheControl.noStore();

  private final Path root;
  private final SpaProperties properties;

  SpaConfiguration(SpaProperties properties) {
    this.properties = properties;
    this.root = Path.of(properties.root()).toAbsolutePath().normalize();
    if (!Files.isRegularFile(root.resolve("index.html"))) {
      throw new IllegalStateException(
          "chalkandtalk.spa.root (SPA_ROOT) must be the built web app directory containing"
              + " index.html: "
              + root);
    }
  }

  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    String location = root.toUri().toString();
    registry
        .addResourceHandler("/assets/**")
        .addResourceLocations(location + "assets/")
        .setCacheControl(HASHED_ASSETS)
        .resourceChain(false)
        .addResolver(new PathResourceResolver());
    registry
        .addResourceHandler("/**")
        .addResourceLocations(location)
        .setCacheControl(NOT_CACHED)
        .resourceChain(false)
        .addResolver(new AppRouteResolver());
  }

  @Bean
  RouterFunction<ServerResponse> spaRoot() {
    Resource index = new FileSystemResource(root.resolve("index.html"));
    return RouterFunctions.route()
        .GET(
            "/",
            request ->
                ServerResponse.ok()
                    .cacheControl(NOT_CACHED)
                    .contentType(MediaType.TEXT_HTML)
                    .body(index))
        .build();
  }

  @Bean
  FilterRegistrationBean<OncePerRequestFilter> spaSecurityHeaders() {
    String policy = properties.contentSecurityPolicy();
    OncePerRequestFilter filter =
        new OncePerRequestFilter() {
          @Override
          protected void doFilterInternal(
              HttpServletRequest request, HttpServletResponse response, FilterChain chain)
              throws ServletException, IOException {
            if (policy != null && !policy.isBlank() && SpaPaths.isWebAppRequest(request)) {
              response.setHeader("Content-Security-Policy", policy);
            }
            chain.doFilter(request, response);
          }
        };
    FilterRegistrationBean<OncePerRequestFilter> registration =
        new FilterRegistrationBean<>(filter);
    registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 20);
    return registration;
  }

  /** Files in the root, else {@code index.html} for app routes; never for server paths. */
  static final class AppRouteResolver extends PathResourceResolver {

    @Override
    protected Resource getResource(String resourcePath, Resource location) throws IOException {
      if (!SpaPaths.isWebAppPath("/" + resourcePath)) {
        return null;
      }
      Resource resource = super.getResource(resourcePath, location);
      if (resource != null) {
        return resource;
      }
      return isAppRoute(resourcePath) ? super.getResource("index.html", location) : null;
    }

    /** A path whose last segment has no extension, such as {@code boards/123} or {@code s/tok}. */
    static boolean isAppRoute(String resourcePath) {
      String last = resourcePath.substring(resourcePath.lastIndexOf('/') + 1);
      return !last.contains(".");
    }
  }
}
