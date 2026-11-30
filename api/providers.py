from ..bot import (
    AntigravityProvider,
    ClaudeCodeProvider,
    CodeBuddyProvider,
    CodexCodeProvider,
    DeepSeekHarnessProvider,
    HermesProvider,
    LocalLlmProvider,
    OpenCodeProvider,
    QwenCodeProvider,
    register_provider,
)
from ..bot.guide import HOST
from ._common import app_path
from .settings import get_setting

register_provider(ClaudeCodeProvider(host=HOST, home_dir=app_path("bot-home")))
register_provider(CodexCodeProvider(host=HOST, home_dir=app_path("bot-home-codex")))
register_provider(QwenCodeProvider(host=HOST, home_dir=app_path("bot-home-qwen")))
register_provider(DeepSeekHarnessProvider(host=HOST, home_dir=app_path("bot-home-deepseek-harness")))
register_provider(HermesProvider(host=HOST, home_dir=app_path("bot-home-hermes"),
                                 ssh_host=lambda: str(get_setting("bot-hermes-ssh-host")),
                                 profile=lambda: str(get_setting("bot-hermes-profile"))))
register_provider(CodeBuddyProvider(host=HOST, home_dir=app_path("bot-home-codebuddy")))
register_provider(OpenCodeProvider(host=HOST, home_dir=app_path("bot-home-opencode")))
register_provider(AntigravityProvider(host=HOST, home_dir=app_path("bot-home-antigravity")))
register_provider(LocalLlmProvider(host=HOST, base_url=lambda: str(get_setting("bot-local-llm-url"))))
