import tzdata  # noqa: F401 - provides IANA time zones on Windows
import uvicorn

from app.main import app


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8001, log_level="warning")
