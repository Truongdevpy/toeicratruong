from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import List, Optional, Dict, Any, Literal
from urllib.parse import urlsplit
from datetime import datetime

class UserRegister(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    referral_code: Optional[str] = None

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class ForgotPasswordRequest(BaseModel):
    email: EmailStr

class VerifyOTPRequest(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=10)

class ResetPasswordRequest(BaseModel):
    email: EmailStr
    otp: Optional[str] = None
    reset_token: Optional[str] = None
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Dict[str, Any]


class CookieSessionResponse(BaseModel):
    session: Literal["cookie"]
    user: Dict[str, Any]

class OnboardingRequest(BaseModel):
    study_purpose: str = Field(min_length=1, max_length=200)
    target_score: int = Field(ge=0, le=990)
    daily_minutes: int = Field(ge=1, le=600)
    focus_skills: List[str] = Field(default_factory=list, max_length=20)

class PlacementSubmitRequest(BaseModel):
    test_type: str  # 'full' or 'custom'
    answers: Dict[str, str]  # question_id -> selected_option
    time_spent_seconds: int = 1200

class LearningNodeUpdate(BaseModel):
    status: Optional[str] = None
    progress_pct: Optional[int] = None
    completed_lessons: Optional[int] = None

class PracticeAnswerSubmit(BaseModel):
    question_id: str
    selected_option: str
    time_spent_sec: int = 20

class DictationCheckRequest(BaseModel):
    question_id: str
    user_text: str
    mode: str = "full"  # full, blanks, keywords

class FlashcardReviewRequest(BaseModel):
    word_id: str
    rating: str  # 'again', 'hard', 'good', 'easy'

class AITutorChatRequest(BaseModel):
    conversation_id: Optional[int] = None
    message: str
    action: Optional[str] = None  # explain_simpler, give_examples, quiz, mistake_analysis

class AIQuestionGenRequest(BaseModel):
    skill: str = "Grammar"
    topic: str = "Word Form"
    difficulty: str = "Medium"
    count: int = 1

class CommunityQuestionAttachment(BaseModel):
    part: int = Field(ge=1, le=7)
    number: int = Field(ge=1)
    prompt: str = Field(default="", max_length=5000)
    passage: str = Field(default="", max_length=40000)
    options: Dict[Literal["A", "B", "C", "D"], str] = Field(default_factory=dict)
    image_url: Optional[str] = Field(default=None, max_length=2048)
    audio_url: Optional[str] = Field(default=None, max_length=2048)

    @field_validator("audio_url", "image_url")
    @classmethod
    def validate_media_url(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        if not value or "\\" in value or any(char.isspace() for char in value):
            raise ValueError("Invalid media URL")
        parsed = urlsplit(value)
        if (value.startswith("/") and not value.startswith("//")) or (
            parsed.scheme in ("http", "https") and parsed.hostname and not parsed.username
        ):
            return value
        raise ValueError("Invalid media URL")

    @field_validator("options")
    @classmethod
    def limit_options(cls, options):
        if any(len(option) > 3000 for option in options.values()):
            raise ValueError("Option text is too long")
        return options


class CommunityPostCreate(BaseModel):
    title: str
    content: str
    question: Optional[CommunityQuestionAttachment] = None
    category: str = Field(
        default="Thảo luận",
        pattern="^(Thảo luận|Kinh nghiệm thi|Ngữ pháp & Từ vựng|Luyện nghe|Tìm bạn học|Hỏi đáp|Hỏi đáp câu hỏi)$",
    )

class CommunityCommentCreate(BaseModel):
    content: str


class FlashcardAddRequest(BaseModel):
    word_id: str
    word: str
    ipa: Optional[str] = None
    meaning: str
    part_of_speech: Optional[str] = None
    example: Optional[str] = None
    audio_url: Optional[str] = None

class DemoLoginRequest(BaseModel):
    role: str = 'student'  # 'student', 'vip', 'admin'
