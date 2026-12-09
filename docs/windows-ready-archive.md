# Активация SGIO Desktop на Windows

Архив содержит установщик `SGIO Desktop Setup … .exe`, утилиту
`sgio-license-issuer.exe` и папку `sgio-issuer-private` с ключами и реестром.

## 1. Разложите файлы

Распакуйте архив в `C:\Users\<ваше_имя>\SGIO-release`. Папку `sgio-issuer-private`
переместите из распакованного архива в `C:\Users\<ваше_имя>\`. Должно получиться так:

```text
C:\Users\<ваше_имя>\SGIO-release\
  SGIO Desktop Setup … .exe
  sgio-license-issuer.exe

C:\Users\<ваше_имя>\sgio-issuer-private\
  private-key.pem
  public-key.pem
  registry.json
  registry.xlsx
```

Если папка `sgio-issuer-private` уже есть на этом компьютере, не заменяйте её без сверки с
текущим реестром. Эта папка остаётся только у автора; пользователю передают установщик и номер.

Откройте PowerShell и задайте пути для следующих команд:

```powershell
$releaseDir = Join-Path $env:USERPROFILE 'SGIO-release'
$issuerDir = Join-Path $env:USERPROFILE 'sgio-issuer-private'
$issuerExe = Join-Path $releaseDir 'sgio-license-issuer.exe'
```

## 2. Выпустите серийный номер

```powershell
& $issuerExe new-serial $issuerDir
```

Утилита напечатает серийный номер. Скопируйте его и передайте пользователю вместе с файлом
`SGIO Desktop Setup … .exe`.

## 3. Пользователь устанавливает приложение и отправляет запрос

Пользователь запускает `Setup.exe`, выбирает папку установки. При
первом запуске приложения он вводит серийный номер, нажимает **«Продолжить»**, затем
**«Скачать запрос JSON»**, выбирает место сохранения и отправляет вам полученный файл
`sgio-activation-request.json`. Создавать файл вручную не нужно.

## 4. Выпустите код активации

Сохраните полученный файл в «Загрузки». Укажите путь к нему:

```powershell
$requestFile = Join-Path $env:USERPROFILE 'Downloads\sgio-activation-request.json'
```

Затем выполните:

```powershell
& $issuerExe issue $issuerDir $requestFile
```

Утилита напечатает код, начинающийся с `SGIO-LIC1.`. Отправьте пользователю весь код одной
строкой. Пользователь вставляет его в поле **«Код активации»** и нажимает **«Активировать»**.

Храните резервную копию всей папки `sgio-issuer-private`: в ней находятся закрытый ключ и
реестр выданных номеров.
