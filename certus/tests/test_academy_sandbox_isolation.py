"""Static fail-closed regression guards for the isolated Academy practice."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "certus"
JS = (ROOT / "operacao-schedules-v2.js").read_text()
DATA = (ROOT / "academy-content.js").read_text()

def test_lesson_is_in_requested_track():
    assert '"category": "Integração de novas empresas"' in DATA
    assert '"id": "pratica-cadastro-funcionario-acesso-sandbox"' in DATA
    assert '"title": "Cadastrar funcionário e liberar acesso ao aplicativo"' in DATA

def test_sandbox_storage_is_namespaced_and_marks_demo_records():
    assert "certus-academy-sandbox:v1:employee-access" in JS
    assert "x.employee.demo===true" in JS
    assert "x.access.demo===true" in JS
    assert "employeeNumber:s.employee.number" in JS

def test_sandbox_handlers_never_use_network_or_real_api():
    block = JS.split("function bindAcademySandbox(host)", 1)[1].split("function showAcademyArticle(id)", 1)[0]
    assert "api(" not in block
    assert "fetch(" not in block
    assert "XMLHttpRequest" not in block
    assert "@example.invalid" in JS
    assert "s.done=true" in block

def test_no_password_mail_or_terminal_activation_in_practice():
    block = JS.split("function academySandboxView()", 1)[1].split("function bindAcademySandbox(host)", 1)[0]
    assert 'type="password"' not in block
    assert "temporary password" not in block.lower()
    assert "sendmail" not in block.lower()
    assert "terminal" not in block.lower()
    assert "nenhuma senha é criada ou exibida" in block.lower()

def test_exit_to_live_area_is_explicit_and_discards_no_demo_data_into_api():
    block = JS.split("function bindAcademySandbox(host)", 1)[1].split("function showAcademyArticle(id)", 1)[0]
    assert "confirm(" in block
    assert "load('employees')" in block
    assert "api(" not in block and "fetch(" not in block

if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn(); print("PASS", name)
