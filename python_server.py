from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
import uvicorn
from rembg import remove, new_session
from PIL import Image, ImageOps, ImageFilter
import io
import base64
import os



app = FastAPI(title="여권사진 누끼따기 API")

# CORS 설정
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 정적 파일 서빙 (CSS, JS 등)
app.mount("/static", StaticFiles(directory="."), name="static")

# 개별 정적 파일들에 대한 라우트 추가
@app.get("/styles.css")
async def serve_css():
    return FileResponse("styles.css", media_type="text/css")

@app.get("/script.js")
async def serve_js():
    return FileResponse("script.js", media_type="application/javascript")

# 여권사진 규격 (픽셀) - 공식 권장 사이즈
PASSPORT_WIDTH = 413
PASSPORT_HEIGHT = 513
DPI = 300  # 해상도 300dpi

# rembg 세션 초기화 (u2netp 모델 - 더 정교한 사람 배경 제거)
rembg_session = new_session('u2netp')

def resize_to_passport_size(image: Image.Image) -> Image.Image:
    """이미지를 여권사진 크기로 조정 (투명도 유지)"""
    # 원본 비율 유지하면서 여권사진 크기에 맞게 조정
    img_ratio = image.width / image.height
    passport_ratio = PASSPORT_WIDTH / PASSPORT_HEIGHT

    if img_ratio > passport_ratio:
        # 이미지가 더 넓은 경우 - 높이를 기준으로 조정
        new_height = PASSPORT_HEIGHT
        new_width = int(new_height * img_ratio)
    else:
        # 이미지가 더 높은 경우 - 너비를 기준으로 조정
        new_width = PASSPORT_WIDTH
        new_height = int(new_width / img_ratio)

    # 리사이즈 (원본 모드 유지)
    resized = image.resize((new_width, new_height), Image.Resampling.LANCZOS)

    # 여권사진 크기의 투명 배경 생성 (RGBA 모드)
    passport_img = Image.new('RGBA', (PASSPORT_WIDTH, PASSPORT_HEIGHT), (0, 0, 0, 0))

    # 중앙에 배치 (얼굴이 상단에 오도록 약간 위로)
    x_offset = (PASSPORT_WIDTH - new_width) // 2
    y_offset = max(0, (PASSPORT_HEIGHT - new_height) // 4)  # 상단 1/4 지점

    # 투명도를 유지하면서 붙이기
    if resized.mode == 'RGBA':
        passport_img.paste(resized, (x_offset, y_offset), resized)
    else:
        passport_img.paste(resized, (x_offset, y_offset))

    return passport_img

# 루트 경로에서 index.html 서빙
@app.get("/")
async def serve_index():
    """메인 페이지 서빙"""
    return FileResponse("index.html", media_type="text/html")

@app.post("/api/remove-background")
async def remove_background_api(image: UploadFile = File(...)):
    """AI 배경 제거 API - 여권사진 규격 (413x513px, 300dpi, JPEG, 500KB 이하)"""
    try:
        # 파일 형식 확인
        if not image.content_type.startswith('image/'):
            raise HTTPException(status_code=400, detail="이미지 파일만 업로드 가능합니다.")

        print(f"이미지 처리 시작: {image.filename}")
        print(f"여권사진 규격: {PASSPORT_WIDTH}x{PASSPORT_HEIGHT}px, {DPI}dpi, JPEG")

        # 이미지 로드
        image_data = await image.read()
        input_image = Image.open(io.BytesIO(image_data))

        print(f"원본 이미지 크기: {input_image.size}")

        # RGBA로 변환 (투명도 지원)
        if input_image.mode != 'RGBA':
            input_image = input_image.convert('RGBA')

        # rembg로 배경 제거 (원본 해상도로 자연스럽게)
        print("AI 배경 제거 중... (원본 품질 유지)")
        output_data = remove(image_data, session=rembg_session)
        output_image = Image.open(io.BytesIO(output_data))

        print("배경 제거 완료")

        # 여권사진 크기로 조정 (투명도 유지)
        passport_image = resize_to_passport_size(output_image)

        # 흰색 배경 생성
        white_bg = Image.new('RGB', (PASSPORT_WIDTH, PASSPORT_HEIGHT), 'white')

        # 투명 배경 이미지를 흰색 배경에 자연스럽게 합성
        if passport_image.mode == 'RGBA':
            # RGB 부분만 추출 (원본 색상 유지)
            rgb_part = passport_image.convert('RGB')
            # 알파 채널을 마스크로 사용
            alpha_mask = passport_image.split()[-1]

            # 매우 약간의 가장자리 부드럽게 처리 (자연스럽게)
            alpha_smooth = alpha_mask.filter(ImageFilter.GaussianBlur(radius=0.3))

            # 흰색 배경에 원본 색상 그대로 합성
            white_bg.paste(rgb_part, (0, 0), alpha_smooth)
        else:
            # RGBA가 아닌 경우 그대로 붙이기
            white_bg.paste(passport_image, (0, 0))

        # 최종 결과 (원본 색상과 품질 유지)
        final_image = white_bg

        # 여권사진 규격에 맞춰 JPEG로 저장 (500KB 이하 목표)
        buffer = io.BytesIO()

        # 품질을 조정하여 500KB 이하로 맞추기
        quality = 95
        while quality > 50:
            buffer.seek(0)
            buffer.truncate()

            # 300dpi로 저장
            final_image.save(buffer, format='JPEG', quality=quality, optimize=True,
                           progressive=True, dpi=(DPI, DPI))

            file_size = buffer.tell()
            print(f"품질 {quality}%: 파일 크기 {file_size/1024:.1f}KB")

            if file_size <= 500 * 1024:  # 500KB 이하
                break
            quality -= 5

        img_base64 = base64.b64encode(buffer.getvalue()).decode()
        final_size_kb = buffer.tell() / 1024

        print(f"처리 완료! 최종 크기: {final_size_kb:.1f}KB, 품질: {quality}%")

        return JSONResponse({
            "success": True,
            "image": f"data:image/jpeg;base64,{img_base64}",
            "specs": {
                "width": PASSPORT_WIDTH,
                "height": PASSPORT_HEIGHT,
                "dpi": DPI,
                "format": "JPEG",
                "size_kb": round(final_size_kb, 1),
                "quality": quality
            },
            "message": f"🎯 여권사진 완성! ({PASSPORT_WIDTH}x{PASSPORT_HEIGHT}px, {DPI}dpi, {final_size_kb:.1f}KB)"
        })

    except Exception as e:
        print(f"오류 발생: {str(e)}")
        raise HTTPException(status_code=500, detail=f"배경 제거 중 오류가 발생했습니다: {str(e)}")

@app.get("/health")
async def health_check():
    """서버 상태 확인"""
    return {"status": "healthy", "message": "파이썬 AI 서버가 정상 작동 중입니다!"}

if __name__ == "__main__":
    print("🚀 파이썬 AI 누끼따기 서버 시작!")
    print("📸 최고 품질의 여권사진 배경 제거 서비스")

    # Railway에서는 PORT 환경변수 사용
    port = int(os.environ.get("PORT", 8000))
    print(f"🔗 서버 포트: {port}")

    uvicorn.run(
        app,
        host="0.0.0.0",
        port=port
    )
