import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class AIChatAskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


class AIChatExchangeResponse(BaseModel):
    id: uuid.UUID
    question: str
    answer: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AIChatHistoryResponse(BaseModel):
    items: list[AIChatExchangeResponse]
