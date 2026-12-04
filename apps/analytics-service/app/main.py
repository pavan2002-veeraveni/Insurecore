from fastapi import FastAPI
from app.api.routes import router as api_v1_router
from app.core.config import settings

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Decimal-precision premium/eligibility calculation engine and advisory claims analytics service.",
)

app.include_router(api_v1_router)


@app.get("/health", tags=["Health"])
def health_check():
    return {"status": "ok", "service": "analytics-service", "env": settings.app_env}


@app.get("/ready", tags=["Health"])
def readiness_check():
    return {"status": "ready", "service": "analytics-service"}
