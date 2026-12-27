# dsh-secret-firewall

A secret firewall plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).

Tool results that contain API keys, tokens, JWTs, or private keys are masked before they enter the session log and the model context; messages entering each step are masked at log write time; tool calls that read sensitive files such as `.env` or `id_rsa` ask you first. Paths listed in `maskAllowPaths` keep their real values in tool results while the read guard still applies. Everything is configurable in the plugin's settings page (**Settings → Secret firewall**) — changes take effect immediately.

![Feature result](docs/preview.svg)

## Install

Requires DSH 0.3.0-rc.5 or later.

```sh
dsh plugin --profile <your-profile> add dsh-secret-firewall
```

or in DeepSeek Harness: **Plugins → Add plugin** and pick this directory.

## Documentation

See the [repository README](https://github.com/printfCYQ/dsh-secret-firewall#readme) for the full configuration reference, the defense-layer architecture, and design notes.

## License

[MIT](https://github.com/printfCYQ/dsh-secret-firewall/blob/main/LICENSE)
