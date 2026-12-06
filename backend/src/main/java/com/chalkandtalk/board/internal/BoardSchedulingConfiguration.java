package com.chalkandtalk.board.internal;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Enables {@code @Scheduled} jobs such as {@link RevisionRetentionJob}. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
class BoardSchedulingConfiguration {}
