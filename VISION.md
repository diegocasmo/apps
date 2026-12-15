# Vision

Keep one app per product in this repository so we can share fixes and deploy each app independently.

## What we share

Keep common behavior in shared packages and use the same versions of shared dependencies. Write one set of instructions that people and coding agents can follow regardless of the tools they use.

## What stays separate

Each app has its own users, organizations, sessions, database and secrets. Access to one product grants no access to another.

## How people and agents use each product

Give every product a public homepage and a fast, accessible web app that works on any screen.

The web app, the Model Context Protocol (MCP) server and direct clients use the same versioned HTTP API for every product operation. Agents should be able to discover, understand and use the API without human guidance.

## How we start a product

Start from a working example that we deploy and test like any other app. Reuse its code without copying its data or secrets.
