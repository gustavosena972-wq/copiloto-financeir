"""Installs the test APK on an emulator, signs in with a throwaway account, restarts the app and checks the login.

The account is created before and deleted after, always. Usage: android_smoke.py app.apk config.ts
"""
import json, re, secrets, subprocess, sys, time, urllib.request
import xml.etree.ElementTree as ET

APK, CONFIG = sys.argv[1:3]
PKG = 'br.com.copiloto.financeiro.beta'
config = open(CONFIG).read()
URL = re.search(r'https://[a-z]+\.supabase\.co', config)[0]
KEY = re.search(r'sb_publishable_[\w-]+', config)[0]
LEGAL = 'termos-v5+privacidade-v4'


def api(path, body, token=None):
    headers = {'apikey': KEY, 'Content-Type': 'application/json', 'User-Agent': 'app-smoke-test'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    with urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), headers), timeout=30) as r:
        text = r.read().decode()
    return json.loads(text) if text else None


voice_problem = ''


def adb(*args, check=True):
    return subprocess.run(['adb', *args], capture_output=True, text=True, check=check, timeout=120).stdout


def nodes():
    adb('shell', 'rm', '-f', '/sdcard/ui.xml')  # a moving screen gives no dump, and the old one would be read again
    adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml', check=False)
    xml = adb('exec-out', 'cat', '/sdcard/ui.xml', check=False)
    try:
        return [n.attrib for n in ET.fromstring(xml).iter('node')]
    except ET.ParseError:
        return []


def find(label, seconds=60, cls=''):
    end = time.time() + seconds
    while True:
        seen = nodes()
        hits = [n for n in seen if label in (n['text'], n['content-desc']) and cls in n['class']]
        if hits:
            return hits[-1]
        crash = adb('logcat', '-d', '-b', 'crash', check=False)
        if PKG in crash:
            raise SystemExit('o app fechou sozinho\n' + crash[:6000])
        wait = [n for n in seen if n['text'] == 'Wait']  # "isn't responding" from the slow emulator itself
        if wait:
            tap(wait[0])
        if time.time() > end:
            raise SystemExit(f'nao apareceu: {label}. Na tela: ' + ' | '.join(t for n in seen if (t := n['text'] or n['content-desc'])))
        time.sleep(1)


def find_any(labels, seconds=40):
    end = time.time() + seconds
    while time.time() < end:
        for n in nodes():
            if any(t in (n['text'] + n['content-desc']) for t in labels):
                return n
        time.sleep(1)
    find(labels[0], 1)


def tap(node):
    x1, y1, x2, y2 = map(int, re.findall(r'\d+', node['bounds']))
    adb('shell', 'input', 'tap', str((x1 + x2) // 2), str((y1 + y2) // 2))
    time.sleep(1)


def write(label, text, placeholder):
    """Types and looks at the field: the slow emulator drops keys sent before the field is ready."""
    for _ in range(6):
        field = find(label, cls='EditText')
        if field['text'] not in ('', placeholder):
            if len(field['text']) == len(text):
                return
            adb('shell', 'input', 'keyevent', *['67'] * len(field['text']))
        tap(field)
        for _ in range(15):
            if find(label, cls='EditText')['focused'] == 'true':
                break
            time.sleep(1)
        time.sleep(3)
        adb('shell', 'input', 'text', text)
        time.sleep(3)
    shot('digitar')
    raise SystemExit(f'o campo {label} nao recebeu o texto; ficou com {len(field["text"])} de {len(text)} letras')


def launch():
    adb('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1')


def shot(name):
    with open(name + '.png', 'wb') as f:
        f.write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=60).stdout)


def stored():
    db = f'/data/data/{PKG}/databases/RKStorage'
    return adb('shell', f'cat {db} {db}-wal {db}-journal 2>/dev/null | strings', check=False)


user, password = 'teste-zelo-' + secrets.token_hex(4), 'Zz9' + secrets.token_hex(12)
account = api('/functions/v1/autenticacao-usuario', {
    'action': 'signup', 'username': user, 'password': password, 'name': 'Teste Lúcia',
    'acceptedTerms': True, 'acceptedAdult': True, 'legalVersion': LEGAL})
token = account['session']['access_token']
try:
    api('/rest/v1/rpc/criar_familia', {'p_nome': 'Teste'}, token)
    adb('root'); adb('wait-for-device')
    adb('install', '-r', APK)
    # The emulator's own launcher hangs, and its warning takes the keys meant for the app.
    adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')
    adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS', check=False)
    adb('logcat', '-c', check=False)
    launch()
    find('Entrar', 120); shot('1-entrar')
    write('Usuário', user, 'Seu usuário')
    write('Senha', password, 'Sua senha')
    adb('shell', 'input', 'keyevent', '111')  # hides the keyboard
    tap(find('Entrar'))
    find('Início', 60); shot('2-entrou'); print('OK entrou')
    saved = stored()
    assert 'zelo1:' in saved, 'o login nao foi criptografado'
    assert 'refresh_token' not in saved, 'o login ficou legivel'
    print('OK login criptografado')
    adb('shell', 'am', 'force-stop', PKG); time.sleep(2); launch()
    find('Início', 90); shot('3-reabriu'); print('OK continuou dentro depois de fechar')
    tap(find('Mais')); find('Relatórios'); shot('4-mais'); print('OK abriu outra aba')
    # The microphone button: asks permission, listens, and never closes the app. The emulator has no voice to hear.
    try:
        tap(find('Início')); tap(find('Anotar gasto ou entrada')); tap(find_any(['Falar ']))
        tap(find_any(['While using the app'])); time.sleep(3); shot('5-voz')  # listening: the waves move, so the screen can only be photographed
        assert 'RECORD_AUDIO: granted=true' in adb('shell', 'dumpsys', 'package', PKG), 'a permissao nao foi dada'
        print('OK microfone permitido')
        find_any(['Falar '], 60); shot('6-voz-fim')
        said = [n['text'] for n in nodes() if re.search('Não ouvi|Não deu|reconhecimento de voz|Baixe o português|Sem internet|ocupado', n['text'])]
        assert said, 'parou de ouvir sem explicar'
        print('OK parou de ouvir sozinho e explicou:', said[0])
    except (SystemExit, AssertionError) as e:
        if 'fechou sozinho' in str(e):
            raise
        voice_problem = str(e); shot('5-voz-erro'); print('FALHOU a voz:', e)  # the rest is still worth checking

    if 'BankNoticeService' in adb('shell', 'dumpsys', 'package', PKG):
        # Bank notices, for real: a notification is posted with the app closed, and the app must ask about it and save it.
        adb('shell', 'am', 'force-stop', PKG); launch()
        find('Início', 90); tap(find('Mais')); tap(find('Avisos do banco')); find('Antes de ativar'); shot('7-avisos')
        # The emulator has no bank, so the phone's own shell plays the bank from here on.
        box = f'/data/data/{PKG}/no_backup/bank-notices.json'
        state = json.dumps({'owner': account['session']['user']['id'], 'packages': ['com.android.shell', 'com.nu.production'], 'items': []})
        who = adb('shell', f'stat -c %u /data/data/{PKG}').strip()
        adb('shell', f"mkdir -p $(dirname {box}) && echo '{state}' > {box} && chown -R {who}:{who} $(dirname {box}) && restorecon -R $(dirname {box})")
        adb('shell', f'cmd notification allow_listener {PKG}/br.com.zelo.banknotices.BankNoticeService')
        adb('shell', 'input', 'keyevent', '3'); time.sleep(5)
        for n, (title, text) in enumerate([('Compra aprovada', 'Compra de R\\$ 45,90 APROVADA em PADARIA SOL'), ('Bom dia', 'Texto sem dinheiro nenhum')]):
            adb('shell', f"su 2000 cmd notification post -t '{title}' t{n} \"{text}\"")
        for _ in range(20):
            kept = json.loads(adb('shell', f'cat {box}'))['items']
            if kept:
                break
            time.sleep(1)
        time.sleep(3)
        kept = [i['text'] for i in json.loads(adb('shell', f'cat {box}'))['items']]
        if not kept:
            print(adb('shell', f'cat {box}'), adb('shell', "dumpsys notification --noredact | grep -iE 'zelo|NotificationRecord|shell' | cut -c1-200 | head -40", check=False))
        assert kept == ['Compra aprovada\nCompra de R$ 45,90 APROVADA em PADARIA SOL'], f'avisos guardados: {kept}'
        print('OK guardou so o aviso com dinheiro')
        adb('shell', 'am', 'force-stop', PKG); launch()
        tap(find_any(['Chegou 1 aviso do banco'], 90)); find('Posso anotar assim?'); shot('8-pergunta')
        tap(find('Pode anotar')); find('Tudo respondido'); shot('9-respondido')
        req = urllib.request.Request(URL + '/rest/v1/lancamentos?select=descricao,valor,tipo', headers={'apikey': KEY, 'Authorization': 'Bearer ' + token, 'User-Agent': 'app-smoke-test'})
        rows = json.loads(urllib.request.urlopen(req, timeout=30).read())
        assert [(r['descricao'], float(r['valor']), r['tipo']) for r in rows] == [('Padaria Sol', 45.9, 'despesa')], rows
        assert not json.loads(adb('shell', f'cat {box}'))['items'], 'o texto do aviso nao foi apagado'
        print('OK aviso do banco virou gasto e o texto foi apagado')
    else:
        print('avisos do banco: fora deste pacote')
finally:
    shot('fim')
    api('/rest/v1/rpc/excluir_minha_conta', {}, token)
    print('conta de teste apagada')
if voice_problem:
    raise SystemExit('a voz falhou: ' + voice_problem)
if f'ANR in {PKG}' in adb('logcat', '-d', check=False):
    print('aviso: o app ficou sem responder em algum momento')
if PKG in adb('logcat', '-d', '-b', 'crash', check=False):
    raise SystemExit('o app fechou sozinho depois do teste')
