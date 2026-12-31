# Accounts to set up

Put values in `.env.local` yourself. Never paste them into a chat.

1. **Neon**: create a project and a `dev` branch. Turn on Auth for the branch. Copy the pooled connection string and the Auth URL.
2. **Cookie secret**: run `openssl rand -base64 32`.
3. **Google**: on the dev branch you can test with Neon's shared keys. Before launch, create your own OAuth client in Google Cloud (type: Web application). Redirect URI: `{NEON_AUTH_BASE_URL}/callback/google`. Add the keys in the Neon Console, add your domain to trusted domains, and publish the consent screen.
4. **Vercel**: import the Git repository and add the same variables. Preview should use the dev branch, Production the main branch.
5. **Telegram (stage 2)**: create the bot with @BotFather.
