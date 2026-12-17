from .base import MediaProvider, fill_template
from .http import HttpProvider
from .sample import SampleProvider
from .template import TemplateProvider
from . import flicx
register(flicx)
#: Provider classes by the "type" used in providers.config.
PROVIDER_TYPES: dict[str, type[MediaProvider]] = {
    "sample": SampleProvider,
    "http": HttpProvider,
    "template": TemplateProvider,
}


def register_provider_type(key: str, cls: type[MediaProvider]) -> None:
    """Make a custom MediaProvider subclass usable as "type": key."""
    PROVIDER_TYPES[key] = cls


__all__ = ["MediaProvider", "fill_template", "PROVIDER_TYPES", "register_provider_type",
           "SampleProvider", "HttpProvider", "TemplateProvider"]
