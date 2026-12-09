# nano-banana-mcp

Claude에서 Google 나노바나나 3(`gemini-nano-banana-3`)로 이미지를 만들고 편집하는 커스텀 커넥터입니다. Cloudflare Workers에서 도는 원격 MCP 서버이고, Gemini API 키는 Worker 비밀값으로만 보관합니다.

## 배포

내 컴퓨터의 이 폴더(`nano-banana-mcp`)에서 실행합니다. Node.js가 필요합니다.

1. Cloudflare에 로그인합니다.

```bash
npx wrangler login
```

2. 배포합니다. 끝나면 `https://nano-banana-mcp.<계정이름>.workers.dev` 주소가 출력됩니다.

```bash
npx wrangler deploy
```

3. Gemini API 키를 넣습니다. 실행하면 값을 묻습니다.

```bash
npx wrangler secret put GEMINI_API_KEY
```

4. 접속 토큰을 넣습니다. 남이 추측할 수 없는 긴 임의 문자열(영문·숫자 32자 이상)을 직접 정해 입력합니다.

```bash
npx wrangler secret put ACCESS_TOKEN
```

## Claude에 연결

1. https://claude.ai/customize/connectors 에서 커스텀 커넥터를 추가합니다.
2. URL에 `https://nano-banana-mcp.<계정이름>.workers.dev/mcp/<접속 토큰>` 을 넣습니다.
3. 새 대화를 열고 "나노바나나로 ○○ 이미지 만들어줘"라고 요청합니다.

이 URL은 비밀번호와 같습니다. URL을 아는 사람은 내 Gemini 키로 이미지를 만들 수 있으니 공유하지 마세요. 노출됐다면 4번 명령으로 토큰을 바꾸고 커넥터 URL도 고칩니다.

## 동작

- 도구는 `generate_image` 하나입니다. 프롬프트, 비율, 크기(1K·2K·4K), 형식(jpeg·png·webp), 투명 배경, 참조 이미지 URL(최대 6장)을 받습니다.
- 결과 이미지는 KV(`nano-banana-mcp-images`)에 저장하고 `/img/...` 링크로 돌려줍니다. 링크는 주소를 아는 사람 누구나 열 수 있고 30일 뒤 사라집니다(`wrangler.jsonc`의 `IMAGE_TTL_DAYS`).
- 이전 결과를 고치려면 그 링크를 참조 이미지로 넘기면 됩니다.
- 비용은 Google Gemini API 사용량으로 청구됩니다.
