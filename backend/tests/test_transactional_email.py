from services import email_service


def test_dev_reset_link_is_printed_only_in_development(monkeypatch, capsys):
    for variable in ('EMAIL_PROVIDER', 'SMTP_HOST', 'RESEND_API_KEY'):
        monkeypatch.delenv(variable, raising=False)
    reset_url = 'http://localhost:5173/reset-password#token=test-fixture'
    monkeypatch.setenv('ENVIRONMENT', 'development')
    assert not email_service.send_email('learner@example.test', 'Reset', 'Reset body', dev_reset_url=reset_url)
    assert reset_url in capsys.readouterr().out
    monkeypatch.setenv('ENVIRONMENT', 'production')
    assert not email_service.send_email('learner@example.test', 'Reset', 'Reset body', dev_reset_url=reset_url)
    assert not capsys.readouterr().out


def test_resend_uses_configured_sender_and_timeout(monkeypatch):
    monkeypatch.setenv('EMAIL_PROVIDER', 'resend')
    monkeypatch.setenv('RESEND_API_KEY', 'fixture-key')
    monkeypatch.setenv('EMAIL_FROM', 'support@example.test')
    sent = []

    def send(url, **kwargs):
        sent.append((url, kwargs))
        return type('Response', (), {'raise_for_status': lambda self: None})()

    monkeypatch.setattr(email_service.httpx, 'post', send)
    assert email_service.send_vip_activation_email('learner@example.test', 'Learner', 'VIP 1 Tháng', '30/12/2026')
    url, data = sent[0]
    assert url == 'https://api.resend.com/emails'
    assert data['timeout'] == 8
    assert 'support@example.test' in data['json']['from']
    assert data['json']['to'] == ['learner@example.test']
    assert 'VIP 1 Tháng' in data['json']['text']
