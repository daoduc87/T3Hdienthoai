import { useEffect, useState } from 'react';
import { requestGetProductFlashSale } from '../config/request';
import { Link } from 'react-router-dom';

function FlashSale() {
    const [products, setProducts] = useState([]);
    const [timeLeft, setTimeLeft] = useState(6 * 3600 + 24 * 60 + 60); // ví dụ 6h24m60s

    useEffect(() => {
        const fetchProductFlashSale = async () => {
            const res = await requestGetProductFlashSale();
            setProducts(res.metadata);
        };
        fetchProductFlashSale();
    }, []);

    useEffect(() => {
        const timer = setInterval(() => {
            setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    const formatTime = (seconds) => {
        const h = String(Math.floor(seconds / 3600)).padStart(2, '0');
        const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
        const s = String(seconds % 60).padStart(2, '0');
        return { h, m, s };
    };

    const { h, m, s } = formatTime(timeLeft);

    return (
        <div className="bg-white p-4 rounded-lg shadow-md mt-10">
            {/* Header Flash Sale */}
            <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                    <img
                        src="	https://deo.shopeemobile.com/shopee/shopee-pcmall-live-sg/flashsale/5112f196d53068a0c14b.png"
                        alt=""
                        className="h-6"
                    />
                    <div className="flex items-center gap-2 text-white font-bold">
                        <span className="bg-black px-2 py-1 rounded">{h}</span>
                        <span>:</span>
                        <span className="bg-black px-2 py-1 rounded">{m}</span>
                        <span>:</span>
                        <span className="bg-black px-2 py-1 rounded">{s}</span>
                    </div>
                </div>
                <Link to="/flash-sale" className="text-red-500 hover:underline">
                    Xem tất cả &gt;
                </Link>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                {products.slice(0, 10).map((p) => {
                    const mainImage = p.imagesProduct.split(',')[0];
                    const discount = p.discountProduct;
                    const oldPrice = p.priceProduct;
                    const salePrice = Math.round(p.priceProduct * (1 - discount / 100));

                    return (
                        <Link key={p.id} to={`/product/${p.id}`}>
                            <div className="cursor-pointer rounded-2xl bg-white p-3 shadow transition hover:shadow-lg h-full">
                                <div className="relative">
                                    {discount > 0 && (
                                        <span className="absolute top-2 left-2 bg-red-500 text-white text-xs px-2 py-1 rounded">
                                            -{discount}%
                                        </span>
                                    )}
                                    <img
                                        src={`${import.meta.env.VITE_URL_IMAGE}/uploads/products/${mainImage}`}
                                        alt={p.nameProduct}
                                        className="w-full h-[180px] object-contain"
                                    />
                                </div>
                                <div className="p-3 space-y-1">
                                    <h3 className="text-sm font-medium line-clamp-2">{p.nameProduct}</h3>
                                    <div className="flex justify-between items-center">
                                        <div className="flex flex-col">
                                            {discount > 0 && (
                                                <span className="text-gray-400 text-sm line-through">
                                                    {oldPrice.toLocaleString()}đ
                                                </span>
                                            )}
                                            <span className="text-red-600 font-bold">
                                                {salePrice.toLocaleString()}đ
                                            </span>
                                        </div>
                                        {/* Tồn kho */}
                                        {p.stockProduct > 0 ? (
                                            <span className="text-green-600 text-xs font-medium">
                                                Còn {p.stockProduct}
                                            </span>
                                        ) : (
                                            <span className="text-red-500 text-xs font-medium">Hết hàng</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}

export default FlashSale;
