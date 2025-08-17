// 여권 사진 가이드 & 변환기
class PassportPhotoConverter {
    constructor() {
        this.video = document.getElementById('video');
        this.resultCanvas = document.getElementById('result-canvas');
        this.captureBtn = document.getElementById('capture-btn');
        this.flipBtn = document.getElementById('flip-btn');
        this.retakeBtn = document.getElementById('retake-btn');
        this.whiteBgBtn = document.getElementById('white-bg-btn');
        this.downloadBtn = document.getElementById('download-btn');
        this.retryBtn = document.getElementById('retry-btn');

        // 커피 모달 요소들
        this.coffeeModal = document.getElementById('coffee-modal');
        this.coffeeSupportBtn = document.getElementById('coffee-support-btn');
        this.coffeeLaterBtn = document.getElementById('coffee-later-btn');
        this.coffeeCloseBtn = document.querySelector('.coffee-close');

        // 파이썬 AI 서버 URL (환경에 따라 자동 설정)
        this.serverUrl = window.location.origin;
        
        this.cameraSection = document.getElementById('camera-section');
        this.resultSection = document.getElementById('result-section');
        this.errorSection = document.getElementById('error-section');
        this.errorMessage = document.getElementById('error-message');
        this.loadingStatus = document.getElementById('loading-status');
        
        this.stream = null;
        this.capturedImageData = null;
        this.processedImageData = null;
        this.pythonAIReady = false;
        this.isFlipped = true; // 기본적으로 좌우반전 상태
        
        // 여권 사진 규격 (공식 권장 사이즈)
        this.PASSPORT_WIDTH = 413;   // 413px (300dpi 기준)
        this.PASSPORT_HEIGHT = 513;  // 513px (300dpi 기준)
        this.FACE_MIN_HEIGHT = 380;  // 얼굴 최소 높이
        this.FACE_MAX_HEIGHT = 420;  // 얼굴 최대 높이
        
        this.init();
    }
    
    async init() {
        this.setupEventListeners();
        await this.initializePythonAI();
        await this.startCamera();
    }

    async initializePythonAI() {
        try {
            this.loadingStatus.textContent = '🐍 파이썬 AI 서버 연결 중...';

            // 파이썬 서버 상태 확인
            try {
                const response = await fetch(`${this.serverUrl}/health`);
                if (response.ok) {
                    const data = await response.json();
                    console.log('파이썬 서버 연결 성공:', data.message);
                    this.pythonAIReady = true;
                } else {
                    throw new Error('서버 응답 오류');
                }
            } catch (error) {
                console.warn('파이썬 서버 연결 실패:', error);
                this.pythonAIReady = false;
            }

            if (this.pythonAIReady) {
                this.loadingStatus.textContent = '🎯 최고급 AI 누끼따기 준비 완료!';
            } else {
                this.loadingStatus.textContent = '기본 배경 제거 모드로 동작합니다';
            }

            setTimeout(() => {
                this.loadingStatus.classList.add('hidden');
            }, 2000);

        } catch (error) {
            console.error('AI 초기화 오류:', error);
            this.loadingStatus.textContent = '기본 배경 제거 모드로 동작합니다';
            setTimeout(() => {
                this.loadingStatus.classList.add('hidden');
            }, 3000);
        }
    }


    
    setupEventListeners() {
        this.captureBtn.addEventListener('click', () => this.capturePhoto());
        this.flipBtn.addEventListener('click', () => this.toggleFlip());
        this.retakeBtn.addEventListener('click', () => this.retakePhoto());
        this.whiteBgBtn.addEventListener('click', () => this.applyAIBackgroundRemoval());
        this.downloadBtn.addEventListener('click', () => this.downloadPhoto());
        this.retryBtn.addEventListener('click', () => this.startCamera());

        // 커피 모달 이벤트 리스너
        this.coffeeSupportBtn.addEventListener('click', () => this.openCoffeePage());
        this.coffeeLaterBtn.addEventListener('click', () => this.hideCoffeeModal());
        this.coffeeCloseBtn.addEventListener('click', () => this.hideCoffeeModal());

        // 모달 배경 클릭 시 닫기
        this.coffeeModal.addEventListener('click', (e) => {
            if (e.target === this.coffeeModal) {
                this.hideCoffeeModal();
            }
        });


    }

    toggleFlip() {
        this.isFlipped = !this.isFlipped;
        this.updateVideoFlip();

        // 버튼 텍스트 업데이트
        this.flipBtn.textContent = this.isFlipped ? '🔄 좌우반전 ON' : '🔄 좌우반전 OFF';
    }

    updateVideoFlip() {
        if (this.isFlipped) {
            this.video.style.transform = 'scaleX(-1)';
        } else {
            this.video.style.transform = 'scaleX(1)';
        }
    }

    async startCamera() {
        try {
            // 로딩 상태 표시
            this.captureBtn.disabled = true;
            this.captureBtn.textContent = '카메라 준비 중...';

            // 기존 스트림이 있다면 정지
            if (this.stream) {
                this.stream.getTracks().forEach(track => track.stop());
            }

            // 브라우저 지원 확인
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('이 브라우저는 카메라 기능을 지원하지 않습니다.');
            }

            // 카메라 스트림 요청 (초고화질 설정)
            this.stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    width: { ideal: 1920, min: 1280 },
                    height: { ideal: 1080, min: 720 },
                    facingMode: 'user',
                    frameRate: { ideal: 30 }
                }
            });

            this.video.srcObject = this.stream;

            // 비디오 로드 완료 대기
            await new Promise((resolve) => {
                this.video.onloadedmetadata = resolve;
            });

            // 카메라 준비 완료
            this.captureBtn.disabled = false;
            this.captureBtn.textContent = '촬영하기';

            // 초기 좌우반전 상태 적용
            this.updateVideoFlip();
            this.flipBtn.textContent = this.isFlipped ? '🔄 좌우반전 ON' : '🔄 좌우반전 OFF';

            this.showSection('camera');

        } catch (error) {
            console.error('카메라 접근 오류:', error);
            this.handleCameraError(error);
        }
    }
    
    handleCameraError(error) {
        let message = '카메라에 접근할 수 없습니다.';
        let suggestion = '';

        if (error.name === 'NotAllowedError') {
            message = '카메라 권한이 거부되었습니다.';
            suggestion = '브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
        } else if (error.name === 'NotFoundError') {
            message = '카메라를 찾을 수 없습니다.';
            suggestion = '카메라가 연결되어 있는지 확인하고 다시 시도해주세요.';
        } else if (error.name === 'NotReadableError') {
            message = '카메라가 다른 애플리케이션에서 사용 중입니다.';
            suggestion = '다른 애플리케이션을 종료하고 다시 시도해주세요.';
        } else if (error.name === 'OverconstrainedError') {
            message = '요청한 카메라 설정을 지원하지 않습니다.';
            suggestion = '다른 카메라를 사용하거나 브라우저를 업데이트해주세요.';
        } else if (error.message.includes('지원하지 않습니다')) {
            message = error.message;
            suggestion = 'Chrome, Firefox, Safari 등 최신 브라우저를 사용해주세요.';
        }

        this.errorMessage.innerHTML = `
            <strong>${message}</strong><br>
            <small style="color: #666; margin-top: 10px; display: block;">${suggestion}</small>
        `;

        // 버튼 상태 복원
        this.captureBtn.disabled = false;
        this.captureBtn.textContent = '촬영하기';

        this.showSection('error');
    }
    
    capturePhoto() {
        try {
            // 촬영 버튼 비활성화 및 상태 표시
            this.captureBtn.disabled = true;
            this.captureBtn.textContent = '처리 중...';

            // 비디오가 준비되었는지 확인
            if (this.video.videoWidth === 0 || this.video.videoHeight === 0) {
                throw new Error('카메라가 준비되지 않았습니다. 잠시 후 다시 시도해주세요.');
            }

            // 촬영 효과 (플래시)
            this.showCaptureEffect();

            // 가이드라인 비율 기반 크롭 (더 간단한 방법)
            // SVG 가이드라인: viewBox="0 0 350 450", 가이드 영역: x=50, y=50, width=250, height=320
            const guideRatioX = 50 / 350;      // 0.143 (14.3%)
            const guideRatioY = 50 / 450;      // 0.111 (11.1%)
            const guideRatioWidth = 250 / 350; // 0.714 (71.4%)
            const guideRatioHeight = 320 / 450; // 0.711 (71.1%)

            // 전체 비디오 프레임을 임시 캔버스에 그리기
            const fullCanvas = document.createElement('canvas');
            const fullCtx = fullCanvas.getContext('2d');
            fullCanvas.width = this.video.videoWidth;
            fullCanvas.height = this.video.videoHeight;

            if (this.isFlipped) {
                fullCtx.scale(-1, 1);
                fullCtx.drawImage(this.video, -fullCanvas.width, 0);
            } else {
                fullCtx.drawImage(this.video, 0, 0);
            }

            // 비디오 크기 기준으로 크롭 영역 계산
            const cropX = this.video.videoWidth * guideRatioX;
            const cropY = this.video.videoHeight * guideRatioY;
            const cropWidth = this.video.videoWidth * guideRatioWidth;
            const cropHeight = this.video.videoHeight * guideRatioHeight;

            // 디버깅 로그
            console.log('비디오 크기:', this.video.videoWidth, 'x', this.video.videoHeight);
            console.log('크롭 영역:', Math.round(cropX), Math.round(cropY), Math.round(cropWidth), Math.round(cropHeight));
            console.log('크롭 비율:', guideRatioX.toFixed(3), guideRatioY.toFixed(3), guideRatioWidth.toFixed(3), guideRatioHeight.toFixed(3));

            // 가이드라인 영역만 크롭하여 새 캔버스에 그리기
            const cropCanvas = document.createElement('canvas');
            const cropCtx = cropCanvas.getContext('2d');
            cropCanvas.width = cropWidth;
            cropCanvas.height = cropHeight;

            // 좌우반전 시 크롭 X 좌표 조정
            let finalCropX = cropX;
            if (this.isFlipped) {
                // 좌우반전된 이미지에서는 X 좌표를 반대로 계산
                finalCropX = this.video.videoWidth - cropX - cropWidth;
            }

            // 크롭된 영역을 새 캔버스에 그리기
            cropCtx.drawImage(
                fullCanvas,
                finalCropX, cropY, cropWidth, cropHeight,  // 소스 영역
                0, 0, cropWidth, cropHeight                // 대상 영역
            );

            console.log('최종 크롭 X:', Math.round(finalCropX), '(좌우반전:', this.isFlipped, ')');

            // 캡처된 이미지 데이터 저장
            this.capturedImageData = cropCanvas.toDataURL('image/png');

            // 이미지 처리 및 결과 표시
            this.processAndDisplayImage();

        } catch (error) {
            console.error('사진 촬영 오류:', error);
            alert(error.message || '사진 촬영 중 오류가 발생했습니다.');

            // 버튼 상태 복원
            this.captureBtn.disabled = false;
            this.captureBtn.textContent = '촬영하기';
        }
    }

    showCaptureEffect() {
        // 플래시 효과 생성
        const flash = document.createElement('div');
        flash.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: white;
            z-index: 9999;
            opacity: 0.8;
            pointer-events: none;
        `;

        document.body.appendChild(flash);

        // 플래시 효과 제거
        setTimeout(() => {
            document.body.removeChild(flash);
        }, 150);
    }

    processAndDisplayImage() {
        if (!this.capturedImageData) return;

        // 이미지 로드
        const img = new Image();
        img.onload = () => {
            // 크롭된 이미지를 여권사진 규격으로 조정
            this.resultCanvas.width = this.PASSPORT_WIDTH;
            this.resultCanvas.height = this.PASSPORT_HEIGHT;

            const ctx = this.resultCanvas.getContext('2d');

            // 크롭된 이미지를 여권사진 규격에 맞게 스케일링
            ctx.drawImage(img, 0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);

            // 처리된 이미지 데이터 저장
            this.processedImageData = this.resultCanvas.toDataURL('image/png');
            console.log('📸 이미지 처리 완료:');
            console.log('- 원본 크롭 이미지 크기:', img.width, 'x', img.height);
            console.log('- 여권사진 규격 조정:', this.PASSPORT_WIDTH, 'x', this.PASSPORT_HEIGHT);
            console.log('- processedImageData 저장 완료');

            // 결과 섹션으로 전환
            this.showSection('result');

            // 촬영 버튼 상태 복원
            this.captureBtn.disabled = false;
            this.captureBtn.textContent = '촬영하기';
        };
        img.src = this.capturedImageData;
    }

    cropAndResizeImage(img) {
        // 결과 캔버스 설정
        this.resultCanvas.width = this.PASSPORT_WIDTH;
        this.resultCanvas.height = this.PASSPORT_HEIGHT;

        const ctx = this.resultCanvas.getContext('2d');

        // 원본 이미지 크기
        const originalWidth = img.width;
        const originalHeight = img.height;

        // 여권 사진 비율 (3.5:4.5 = 0.778)
        const targetRatio = this.PASSPORT_WIDTH / this.PASSPORT_HEIGHT;
        const sourceRatio = originalWidth / originalHeight;

        let sourceX, sourceY, sourceWidth, sourceHeight;

        // 여권 사진 규격에 맞게 중앙 크롭
        if (sourceRatio > targetRatio) {
            // 원본이 더 넓은 경우 - 좌우를 자름
            sourceHeight = originalHeight;
            sourceWidth = originalHeight * targetRatio;
            sourceX = (originalWidth - sourceWidth) / 2;
            sourceY = 0;
        } else {
            // 원본이 더 높은 경우 - 상하를 자름
            sourceWidth = originalWidth;
            sourceHeight = originalWidth / targetRatio;
            sourceX = 0;
            sourceY = Math.max(0, (originalHeight - sourceHeight) / 2);
        }

        // 얼굴이 적절한 크기가 되도록 스케일 조정
        // 가이드라인 기준으로 얼굴이 화면의 약 70-80% 정도 차지하도록 조정
        const faceScaleFactor = 0.85; // 얼굴 크기 조정 비율
        const adjustedWidth = sourceWidth * faceScaleFactor;
        const adjustedHeight = sourceHeight * faceScaleFactor;
        const adjustedX = sourceX + (sourceWidth - adjustedWidth) / 2;
        const adjustedY = sourceY + (sourceHeight - adjustedHeight) / 4; // 얼굴이 상단에 위치하도록

        // 배경을 흰색으로 설정
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);

        // 크롭된 이미지를 여권 사진 크기로 그리기
        ctx.drawImage(
            img,
            adjustedX, adjustedY, adjustedWidth, adjustedHeight,
            0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT
        );

        // 추가적인 흰색 배경 처리 (이미지 주변 영역)
        this.applyWhiteBackground(ctx);

        return this.resultCanvas.toDataURL('image/png');
    }

    applyWhiteBackground(ctx) {
        // 이미지 데이터 가져오기
        const imageData = ctx.getImageData(0, 0, this.PASSPORT_WIDTH, this.PASSPORT_HEIGHT);
        const data = imageData.data;

        // 배경 색상 감지 및 흰색으로 변경
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const alpha = data[i + 3];

            // 배경으로 판단되는 색상들을 흰색으로 변경
            // 1. 투명하거나 반투명한 픽셀
            // 2. 매우 어둡거나 밝은 배경색
            // 3. 회색 계열 배경
            const isBackground = (
                alpha < 255 || // 투명/반투명
                (r < 50 && g < 50 && b < 50) || // 매우 어두운 색
                (r > 200 && g > 200 && b > 200) || // 이미 밝은 색
                (Math.abs(r - g) < 30 && Math.abs(g - b) < 30 && Math.abs(r - b) < 30) // 회색 계열
            );

            if (isBackground) {
                data[i] = 255;     // R
                data[i + 1] = 255; // G
                data[i + 2] = 255; // B
                data[i + 3] = 255; // A
            }
        }

        // 수정된 이미지 데이터를 다시 캔버스에 적용
        ctx.putImageData(imageData, 0, 0);
    }

    async applyWhiteBackgroundToResult() {
        if (!this.capturedImageData) {
            alert('변환할 이미지가 없습니다.');
            return;
        }

        try {
            // 버튼 상태 변경
            this.whiteBgBtn.disabled = true;
            this.whiteBgBtn.textContent = '🐍 파이썬 AI 누끼따는 중...';

            if (this.pythonAIReady) {
                // 파이썬 AI 서버 사용
                await this.removeBackgroundWithPythonAI();
            } else {
                alert('AI 배경 제거 서비스가 준비되지 않았습니다. 잠시 후 다시 시도해주세요.');
                return;
            }

        } catch (error) {
            console.error('배경 변경 오류:', error);
            alert('배경 변경 중 오류가 발생했습니다.');
        } finally {
            // 버튼 상태 복원
            this.whiteBgBtn.disabled = false;
            this.whiteBgBtn.textContent = '🤖 AI 배경 제거';
        }
    }

    async removeBackgroundWithPythonAI() {
        try {
            console.log('🐍 파이썬 AI 서버로 배경 제거 시작...');

            // 크롭된 이미지 데이터를 사용 (원본이 아닌 크롭된 사진)
            const imageDataToProcess = this.processedImageData || this.capturedImageData;
            console.log('🔍 AI 배경제거 디버깅:');
            console.log('- capturedImageData 존재:', !!this.capturedImageData);
            console.log('- processedImageData 존재:', !!this.processedImageData);
            console.log('- 처리할 이미지:', imageDataToProcess === this.processedImageData ? '크롭된 사진(processedImageData)' : '원본 사진(capturedImageData)');

            // 이미지 크기 확인을 위해 임시 이미지 생성
            const tempImg = new Image();
            tempImg.onload = () => {
                console.log('- 전송할 이미지 크기:', tempImg.width, 'x', tempImg.height);
            };
            tempImg.src = imageDataToProcess;

            // Base64를 Blob으로 변환
            const response = await fetch(imageDataToProcess);
            const blob = await response.blob();

            // FormData 생성
            const formData = new FormData();
            formData.append('image', blob, 'photo.jpg');

            // 파이썬 서버로 이미지 전송
            const apiResponse = await fetch(`${this.serverUrl}/api/remove-background`, {
                method: 'POST',
                body: formData
            });

            if (!apiResponse.ok) {
                const errorText = await apiResponse.text();
                throw new Error(`서버 오류 (${apiResponse.status}): ${errorText}`);
            }

            const result = await apiResponse.json();

            if (result.success) {
                // 결과 이미지를 캔버스에 그리기
                const img = new Image();
                img.onload = () => {
                    // 캔버스 크기 설정
                    this.resultCanvas.width = img.width;
                    this.resultCanvas.height = img.height;

                    const ctx = this.resultCanvas.getContext('2d');
                    ctx.clearRect(0, 0, img.width, img.height);

                    // 처리된 이미지 그리기
                    ctx.drawImage(img, 0, 0);

                    // 처리된 이미지 데이터 업데이트
                    this.processedImageData = this.resultCanvas.toDataURL('image/png');

                    alert('🎯 파이썬 AI 누끼따기 완료!\n✨ 완벽한 여권사진이 준비되었습니다!');
                };
                img.src = result.image;

                console.log('파이썬 AI 배경 제거 완료!');
            } else {
                throw new Error(result.message || '배경 제거 실패');
            }

        } catch (error) {
            console.error('파이썬 AI 배경 제거 오류:', error);

            if (error.message.includes('Failed to fetch')) {
                alert('파이썬 AI 서버에 연결할 수 없습니다.\n터미널에서 "python python_server.py" 실행 후 다시 시도해주세요.');
            } else {
                alert(`배경 제거 중 오류가 발생했습니다: ${error.message}`);
            }
            throw error;
        }
    }











    async applyAIBackgroundRemoval() {
        if (!this.processedImageData && !this.capturedImageData) {
            alert('변환할 이미지가 없습니다.');
            return;
        }

        try {
            this.whiteBgBtn.disabled = true;
            this.whiteBgBtn.textContent = 'AI 처리 중...';

            // Base64 이미지를 Blob으로 변환
            const response = await fetch(this.capturedImageData);
            const blob = await response.blob();

            // FormData 생성
            const formData = new FormData();
            formData.append('image', blob, 'photo.jpg');

            // 서버로 이미지 전송
            console.log('서버로 이미지 전송 중...');
            const apiResponse = await fetch(`${this.serverUrl}/api/remove-background`, {
                method: 'POST',
                body: formData,
                headers: {
                    // CORS 헤더는 자동으로 처리됨
                }
            });

            if (!apiResponse.ok) {
                const errorText = await apiResponse.text();
                throw new Error(`서버 오류 (${apiResponse.status}): ${errorText}`);
            }

            const result = await apiResponse.json();

            if (result.success) {
                // 결과 이미지를 캔버스에 그리기 (서버에서 이미 여권사진 크기로 처리됨)
                const img = new Image();
                img.onload = () => {
                    // 서버에서 처리된 이미지 크기에 맞게 캔버스 설정
                    this.resultCanvas.width = img.width;
                    this.resultCanvas.height = img.height;

                    const ctx = this.resultCanvas.getContext('2d');
                    ctx.clearRect(0, 0, img.width, img.height);

                    // 서버에서 처리된 이미지를 그대로 그리기
                    ctx.drawImage(img, 0, 0);

                    // 처리된 이미지 데이터 업데이트
                    this.processedImageData = this.resultCanvas.toDataURL('image/png');

                    alert('🎯 AI 배경 제거 완료!\n✨ 여권사진 규격으로 자동 조정되었습니다.');
                };
                img.src = result.image;

                console.log('감지된 사람 영역:', result.regions);
            } else {
                throw new Error(result.error || '배경 제거 실패');
            }

        } catch (error) {
            console.error('AI 배경 제거 오류:', error);

            if (error.message.includes('Failed to fetch')) {
                alert('서버에 연결할 수 없습니다. 서버가 실행 중인지 확인해주세요.\n(터미널에서 "npm start" 실행)');
            } else {
                alert(`배경 제거 중 오류가 발생했습니다: ${error.message}`);
            }
        } finally {
            this.whiteBgBtn.disabled = false;
            this.whiteBgBtn.textContent = '🤖 AI 배경 제거';
        }
    }







    displayResult(imageData) {
        // 결과 이미지 데이터 저장 (다운로드용)
        this.processedImageData = imageData;
    }
    
    retakePhoto() {
        // 캡처된 데이터 초기화
        this.capturedImageData = null;
        this.processedImageData = null;

        // 버튼 상태 복원
        this.captureBtn.disabled = false;
        this.captureBtn.textContent = '촬영하기';

        // 카메라 섹션으로 돌아가기
        this.showSection('camera');
    }
    
    downloadPhoto() {
        if (!this.processedImageData) {
            alert('다운로드할 이미지가 없습니다.');
            return;
        }

        try {
            let imageData = this.processedImageData;
            let fileName = `passport_photo_413x513_300dpi_${new Date().getTime()}`;

            // 여권사진 규격에 맞춰 JPEG로 다운로드 (413x513px, 300dpi)
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');

            // 정확한 여권사진 규격 사이즈
            canvas.width = 413;
            canvas.height = 513;

            const img = new Image();
            img.onload = () => {
                // 흰색 배경 추가
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, canvas.width, canvas.height);

                // 이미지를 정확한 사이즈로 그리기
                ctx.drawImage(img, 0, 0, 413, 513);

                // 고품질 JPEG로 변환 (여권사진 규격)
                const jpegData = canvas.toDataURL('image/jpeg', 0.95);
                this.downloadFile(jpegData, `${fileName}.jpg`);

                // 다운로드 완료 후 커피 모달 표시
                setTimeout(() => {
                    this.showCoffeeModal();
                }, 500); // 다운로드 완료 후 0.5초 뒤 표시
            };
            img.src = imageData;

        } catch (error) {
            console.error('다운로드 오류:', error);
            alert('이미지 다운로드 중 오류가 발생했습니다.');
        }
    }

    downloadFile(dataUrl, fileName) {
        const link = document.createElement('a');
        link.download = fileName;
        link.href = dataUrl;

        // 임시로 DOM에 추가하고 클릭하여 다운로드 실행
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
    
    showSection(sectionName) {
        // 모든 섹션 숨기기
        this.cameraSection.classList.remove('active');
        this.resultSection.classList.remove('active');
        this.errorSection.classList.remove('active');
        
        // 선택된 섹션 표시
        switch (sectionName) {
            case 'camera':
                this.cameraSection.classList.add('active');
                break;
            case 'result':
                this.resultSection.classList.add('active');
                break;
            case 'error':
                this.errorSection.classList.add('active');
                break;
        }
    }
    
    // 커피 모달 표시
    showCoffeeModal() {
        this.coffeeModal.classList.add('show');
        document.body.style.overflow = 'hidden'; // 스크롤 방지
    }

    // 커피 모달 숨기기
    hideCoffeeModal() {
        this.coffeeModal.classList.remove('show');
        document.body.style.overflow = ''; // 스크롤 복원
    }

    // 커피 후원 페이지 열기
    openCoffeePage() {
        window.open('https://qr.kakaopay.com/Ej7jLtueI2ee00602', '_blank');
        this.hideCoffeeModal();
    }

    // 리소스 정리
    cleanup() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
        }
    }
}

// 페이지 로드 시 애플리케이션 시작
document.addEventListener('DOMContentLoaded', () => {
    const app = new PassportPhotoConverter();
    
    // 페이지 언로드 시 리소스 정리
    window.addEventListener('beforeunload', () => {
        app.cleanup();
    });
});
