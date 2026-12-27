# dsh-secret-firewall

A secret firewall for DeepSeek Harness. Tool results that contain API keys,
tokens, JWTs, or private keys are masked before they enter the session log and
the model context; tool calls that read sensitive files such as `.env` or
`id_rsa` ask you first; messages entering each step are masked at log write
time, so the durable log and every request derived from it carry the masked
text. Paths listed in `maskAllowPaths` keep their real values in tool results
while the read guard still applies. Everything is configurable in the plugin's
config.
