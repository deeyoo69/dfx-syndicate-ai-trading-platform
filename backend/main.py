import os
import sys
print("\n" + "="*60)
print(f"RUNNING FROM: {os.path.abspath(__file__)}")
print("="*60 + "\n")
sys.stdout.flush()

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from dotenv import load_dotenv
import os

# Load credentials from .env
load_dotenv()

import logging
import sys

# FORCE CONSOLE OUTPUT
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger(__name__)

print("\n" + "="*60)
print("FASTAPI MAIN.PY IS LOADING...")
print("="*60 + "\n")
sys.stdout.flush()

from app.api.endpoints import router
from app.core.config import settings
from app.core.database import engine, Base
from app.services.trade_manager import trade_manager

@asynccontextmanager
async def lifespan(app: FastAPI):
    # START ROBOT IN BACKGROUND (FIRST!)
    print("\n" + "!"*60)
    print("!!! ROBOT DFX SYNDICATE SEDANG DINYALAKAN - REPAIRED STARTUP ACTIVE !!!")
    print("!"*60 + "\n")
    sys.stdout.flush()

    # Start trade manager in background with timeout
    import asyncio
    try:
        # Start trade manager but don't wait forever
        trade_manager.start()
        print("[STARTUP] Trade manager started in background")
    except Exception as e:
        print(f"[STARTUP WARNING] Trade manager failed to start: {e}")

    # Initialize DB (Second)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        print("[STARTUP] Database initialized")
    except Exception as e:
        print(f"[DB ERROR] Skipping DB init: {e}")
        sys.stdout.flush()

    print("[STARTUP] FastAPI server is READY to accept requests")
    sys.stdout.flush()

    yield

    # Cleanup background loop
    try:
        await trade_manager.stop()
    except:
        pass
    try:
        await engine.dispose()
    except:
        pass

app = FastAPI(
    title=f"{settings.PROJECT_NAME} Local API",
    version="1.0.0",
    description="FastAPI backend for the DFX Syndicate semi-autonomous institutional AI trader dashboard.",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Allow all for local testing
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include the endpoints we just moved to the modular folder
app.include_router(router, prefix="/api")

# Because the frontend might be trying to reach `/ws/live` without `/api` prefix,
# Let's also include it at root just in case, or map standard path.
# Actually, router includes it. But the frontend probably looks at `/ws/live`
# So we need to ensure websocket path matches frontend expectations.
# The previous code had it at `@app.websocket("/ws/live")`. 
# Because we prefixed router with /api, it would become /api/ws/live. 
# We should probably mount it without prefix.
app.include_router(router)

@app.get("/")
async def root():
    return {"message": f"{settings.PROJECT_NAME} backend running (Supabase-ready & DB Ready)"}
