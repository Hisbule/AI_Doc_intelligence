from celery import Celery
from app.config import settings
from app.services.pipeline import run_document_pipeline

celery_app = Celery(
    "doc_intelligence",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
)
celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_track_started=True,
    worker_prefetch_multiplier=1,
)


@celery_app.task(name="process_document_task", bind=True, max_retries=2)
def process_document_task(self, document_id: str) -> str:
    return run_document_pipeline(document_id)
