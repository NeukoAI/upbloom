# Paid code reaches the core only over the API and MCP

The core is AGPL-3.0. Paid features (Coach, analysis, billing) live in a private `upbloom-cloud` repo and call the public JSON API and MCP server like any Agent. They never import core packages. This keeps the license line at a network boundary and gives the Coach no access a user's own Agent lacks.
