# Publicar o app Expo no Google Play

O workflow `expo-play-publish.yml` gera o pacote assinado (AAB) com a chave de upload e envia para a faixa **interna**.

Ele roda quando:
- o arquivo `publish-internal.txt` desta pasta muda em um push; ou
- é disparado à mão em Actions → *Expo Play Store publish* (faixa à sua escolha).

Os segredos são os mesmos do workflow do app atual, no ambiente `google-play`:
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`.

O número da versão (`versionCode`) é `1000 + número da execução`, sempre acima do que já foi enviado.
