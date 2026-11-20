import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app.config import Settings
from app.domain.exceptions import UnauthorizedError
from app.infrastructure.auth.jwt import (
    create_access_token,
    create_refresh_token,
    decode_token,
)


@pytest.fixture
def settings() -> Settings:
    return Settings(_env_file=None)


def test_access_token_roundtrip(settings: Settings) -> None:
    payload = decode_token(create_access_token(42, settings), settings)
    assert payload["sub"] == "42"


def test_token_type_marker(settings: Settings) -> None:
    assert decode_token(create_access_token(1, settings), settings)["type"] == "access"
    assert decode_token(create_refresh_token(1, settings), settings)["type"] == "refresh"


def test_decode_with_wrong_secret(settings: Settings) -> None:
    other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    token = jwt.encode({"sub": "1", "type": "access"}, other_key, algorithm="RS256")
    with pytest.raises(UnauthorizedError):
        decode_token(token, settings)


def test_expired_access_token(settings: Settings) -> None:
    expired_settings = settings.model_copy(update={"access_token_ttl_minutes": -1})
    with pytest.raises(UnauthorizedError):
        decode_token(create_access_token(1, expired_settings), expired_settings)


def test_expired_refresh_token(settings: Settings) -> None:
    expired_settings = settings.model_copy(update={"refresh_token_ttl_days": -1})
    with pytest.raises(UnauthorizedError):
        decode_token(create_refresh_token(1, expired_settings), expired_settings)


@pytest.mark.parametrize("token", ["", "not-a-jwt", "a.b.c"])
def test_malformed_token(settings: Settings, token: str) -> None:
    with pytest.raises(UnauthorizedError):
        decode_token(token, settings)
