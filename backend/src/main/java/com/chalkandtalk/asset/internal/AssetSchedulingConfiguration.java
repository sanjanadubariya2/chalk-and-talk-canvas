package com.chalkandtalk.asset.internal;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Enables {@code @Scheduled} maintenance jobs such as {@link OrphanObjectSweeper}. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
class AssetSchedulingConfiguration {}
