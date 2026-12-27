# dsh-secret-firewall

A secret firewall for DeepSeek Harness. Tool results that contain API keys,
tokens, JWTs, or private keys are masked before they enter the session log and
the model context; tool calls that read sensitive files such as `.env` or
`id_rsa` ask you first. Everything is configurable in the plugin's config.
