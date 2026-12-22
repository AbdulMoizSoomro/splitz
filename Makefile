# Makefile for Splitz CI readiness

.PHONY: ready-for-ci

ready-for-ci:
	mvn -B spotless:apply verify -Dstyle.color=never -Dsurefire.useFile=false

