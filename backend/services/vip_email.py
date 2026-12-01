from fastapi import BackgroundTasks, Depends
from sqlalchemy.orm import Session

from database import get_db
from services.email_service import send_vip_activation_email


def get_email_db(background_tasks: BackgroundTasks, db: Session = Depends(get_db)) -> Session:
    db.info['vip_email_sender'] = lambda *notice: background_tasks.add_task(send_vip_activation_email, *notice)
    return db


def send_vip_email_after_commit(db: Session, notice: tuple[str, str, str, str] | None) -> None:
    send = db.info.get('vip_email_sender')
    if send and notice and notice[0]:
        send(*notice)
