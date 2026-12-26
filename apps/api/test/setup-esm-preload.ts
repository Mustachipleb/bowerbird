// Jest ESM preload — see docs in the Bowerbird API test README comment block.
//
// Problem: @nestjs/throttler is CommonJS and synchronously require()s the
// ESM-only @nestjs/common and @nestjs/core. When the test module graph has
// already linked those ESM packages (e.g. via @nestjs/testing or the app
// module itself), Jest's require(esm) cycle guard rejects the re-entry
// ("Cannot require() ES Module ... in a cycle"). In production Node the ESM
// graph fully evaluates @nestjs/common before the CJS throttler is loaded,
// so this never happens there.
//
// Fix: load the ESM-only @nestjs packages into the module registry *before*
// the test graph is walked. A cached, fully-evaluated ESM module is returned
// from the registry instead of re-entering an active walk.
import "@nestjs/common";
import "@nestjs/core";
