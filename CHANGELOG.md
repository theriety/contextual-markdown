# Changelog

All notable changes to this project will be documented in this file.

# 1.1.0 (2026-12-14)

### ✨ Features

- **select:** select nodes by type, ref, attributes and document structure (#3) (5666dca)
- **select:** match nodes by their text and the refs they point to (#4) (3d8b47b)
- **hash:** hash a node's canonical content (#5) (970f150)
- **patch:** edit MDCX source in place by node, keeping every other byte (#6) (b3f7e23)
- **search:** return matching nodes as an MDCX hits document (#8) (322d6d9)
- **stringify:** add an omit option that leaves chosen nodes and attributes out (#9) (c0f7f8b)

### 🐞 Bug Fixes

- keep annotated list items, table rows and block bodies intact (#2) (14caa6c)
- **stringify:** write only the syntax a document needs (#7) (d9ee514)

# 1.0.0 (2026-12-05)

### ✨ Features

- **tree:** define the MDCX document model and its tree utilities (bdc8946)
- **parse:** parse MDCX source into a validated document (42181eb)
- **stringify:** serialize documents back to MDCX source (3024af7)
- **diff:** compare document snapshots semantically (dee4cee)
- **validate:** validate documents against a content-model schema (8dc07d7)

### 📚 Documentation

- document the syntax, API and architecture (bec09f0)

### 🛠 Builds

- lay the foundation for the project (cc31b67)
