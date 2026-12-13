# Migrant

**The DBA that lives in your terminal.**

Migrant is an AI assistant for PostgreSQL. Connect your databases, ask questions in plain English, and get answers drawn from your live schema.

[Website](https://migrant.sh) · [Install](#installation) · [Quick start](#quick-start) · [Contributing](#contributing)

---

## Features

- **Plain-English answers.** Ask how tables relate, what a delete will cascade to, or what a trigger does.
- **Live schema lookup.** Tables, columns, keys, constraints, indexes, views, functions, triggers, enums and extensions are read from PostgreSQL as your questions need them.
- **Multiple databases.** Connect production, staging and development side by side and ask about any of them.
- **Row level security.** See which policies exist, what they allow and whether they are switched on.
- **Read-only SQL with approval.** Migrant writes the query; it runs only after you say yes.
- **Your choice of model.** Anthropic, OpenAI, Google, Mistral, xAI, DeepSeek or OpenRouter, with your own API key.
- **Sessions.** Conversations are saved locally, so you can return to them.

## Installation

Migrant runs on macOS and Linux.

```bash
# curl
curl -fsSL https://migrant.sh/install.sh | bash

# Homebrew
brew install migrant-db/tap/migrant

# npm (requires Bun)
npm install -g migrant-cli

# Bun
bun add -g migrant-cli
```

## Quick start

```bash
migrant login   # sign in through your browser
migrant         # open Migrant
```

Then, inside Migrant:

1. `/models` to choose a provider and model and enter your API key.
2. `/connect` to add a PostgreSQL database.
3. Ask a question:

```text
which tables have no primary key?
what happens when an order is deleted?
which policies protect the users table?
```

## Commands

| Command | Description |
| --- | --- |
| `/connect` | Connect a PostgreSQL database |
| `/disconnect` | Disconnect a database |
| `/rename-db` | Give a database a shorter name |
| `/models` | Choose a provider and model |
| `/new` | Start a new session |
| `/sessions` | List and switch sessions |
| `/rename` | Rename the current session |
| `/login` | Sign in |
| `/logout` | Sign out |
| `/help` | Show all commands |
| `/exit` | Quit |

## Privacy and safety

Migrant connects to your database directly from your machine.

| Data | Where it goes |
| --- | --- |
| Connection strings and API keys | Your OS keychain |
| Chat history and schema details | `~/.migrant` on your machine |
| Your messages and the schema details needed to answer them | The model provider you choose |
| Column names and row count of a query result | The model provider you choose |
| Rows of a query result | Your screen only. Not sent to the model and not saved |

Queries run in a read-only transaction with a time limit, after you approve them, and show up to 20 rows.

### Use a read-only role

Read-only transactions do not stop everything a privileged role can do, so connect with a role that can only read. On PostgreSQL 14 or later:

```sql
CREATE ROLE migrant_ro LOGIN PASSWORD 'choose-a-strong-password';
GRANT pg_read_all_data TO migrant_ro;
```

## Development

Requires [Bun](https://bun.sh).

```bash
git clone https://github.com/migrant-db/migrant.git
cd migrant
bun install
bun dev          # run from source
bun test         # run tests
bun run build    # build the npm package
```

Database tests run when `TEST_DATABASE_URL` points to a PostgreSQL database you can safely test against.

```text
src/
  domain/          shared types and application state
  infrastructure/  PostgreSQL, local storage, providers, the agent and commands
  services/        authentication, sessions, memory
  ui/              terminal interface (OpenTUI and React)
```

## Contributing

Bug fixes, new providers and better schema reading are all welcome.

1. Fork the repository and create a branch.
2. Make your change and check it with `bun test`.
3. Open a pull request.

For larger features, please open an issue first.
