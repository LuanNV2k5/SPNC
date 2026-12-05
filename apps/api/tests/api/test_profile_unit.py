import uuid
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.api.deps import get_current_user
from app.db.session import get_db
from app.main import app


def test_profile_updates_only_authenticated_user_and_validates_input():
    user = SimpleNamespace(id=uuid.uuid4(), username="student", email="student@example.com", full_name="Old name", role="STUDENT", status="ACTIVE", force_password_change=False, avatar_data=None)

    class Session:
        def commit(self):
            pass

        def refresh(self, instance):
            assert instance is user

    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_db] = lambda: Session()
    try:
        with TestClient(app) as client:
            response = client.patch("/api/v1/auth/me", json={"full_name": "  New name  ", "avatar_data": None, "role": "ADMIN"})
            assert response.status_code == 200
            assert user.full_name == "New name"
            assert user.role == "STUDENT"
            assert client.patch("/api/v1/auth/me", json={"full_name": "  "}).status_code == 422
            assert client.patch("/api/v1/auth/me", json={"full_name": "Name", "avatar_data": "data:image/svg+xml;base64,AAAA"}).status_code == 422
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_db, None)
