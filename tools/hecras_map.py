import sys, geopandas as gpd,rasterio,numpy as np,matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
from matplotlib.colors import LightSource
B=sys.argv[1]  # the unzipped dehradun_hecras_inputs folder, ending in /
s=rasterio.open(B+'terrain_prepared.tif');z=s.read(1).astype(float);z[z==s.nodata]=np.nan
p=gpd.read_file(B+'perimeter_2D_area.shp');c=gpd.read_file(B+'city_outline_60_wards.shp');q=gpd.read_file(B+'river_inflow_points.shp');print(q.drop(columns='geometry').to_string());print(p.area.sum()/1e6, len(p),p.geometry.type[0])
g=p.geometry[0];print('dist to edge',[round(g.exterior.distance(x)) for x in q.geometry],[g.contains(x) for x in q.geometry])
r,cc=np.where(np.isfinite(z));y=r*29.54;x=cc*29.54;print('area plane slope',np.linalg.lstsq(np.c_[x,y,np.ones_like(x)],z[r,cc],rcond=None)[0][:2]);m=r>z.shape[0]*.66;print('south',np.linalg.lstsq(np.c_[x[m],y[m],np.ones(m.sum())],z[r[m],cc[m]],rcond=None)[0][:2], np.nanmin(z),np.nanmax(z))
# low points along the edge
d=[(k,g.exterior.interpolate(k)) for k in np.arange(0,g.exterior.length,60)]
v=np.array([next(s.sample([(P.x,P.y)]))[0] for _,P in d]);v[v<0]=np.nan
w=25;low=[i for i in range(len(v)) if np.isfinite(v[i]) and v[i]==np.nanmin(np.take(v,range(i-w,i+w+1),mode='wrap'))]
from shapely.ops import substring,unary_union
from shapely import LineString
L=g.exterior.length;q=q.set_index('inflow');E=LineString(list(g.exterior.coords)*1)
k5,k6=[E.project(q.geometry[n]) for n in (5,6)];lo,hi=sorted((k5,k6))
one=substring(E,lo,hi);two=E.difference(one.buffer(5));out=one if one.bounds[1]<p.total_bounds[1]+50 else two
out=out.difference(unary_union([P.buffer(450) for P in q.geometry]));out=out.simplify(5)
st=gpd.read_file('layers/streams.geojson').to_crs(32644)
fig,a=plt.subplots(figsize=(7,8));b=s.bounds
rgb=LightSource(315,45).shade(np.where(np.isnan(z),np.nanmedian(z),z),cmap=plt.cm.Greys_r,vert_exag=4,dx=30,dy=30,blend_mode='soft')
im=a.imshow(rgb*[1,1,1,0]+[0,0,0,1],extent=[b.left,b.right,b.bottom,b.top],alpha=.35)
import matplotlib.patches as mp,matplotlib.path as mpa
im.set_clip_path(mp.PathPatch(mpa.Path(np.array(g.exterior.coords)[:,:2]),transform=a.transData))
st.plot(ax=a,color='#2f78d0',lw=.8);c.boundary.plot(ax=a,color='#12233d',lw=1);p.boundary.plot(ax=a,color='#c94f0a',lw=2)
gpd.GeoSeries([out]).plot(ax=a,color='#12805c',lw=5)
for n,P in q.geometry.items():
    X=P.x+(260 if n==7 else -260 if n==9 else 0);a.plot(X,P.y,'o',ms=14,color='#14467c',mec='w');a.text(X,P.y,str(int(n)),color='w',ha='center',va='center_baseline',fontsize=8,weight='bold')
H=[plt.Line2D([],[],color='#c94f0a',lw=2,label='2D flow area'),plt.Line2D([],[],color='#12233d',lw=1,label='City outline'),plt.Line2D([],[],color='#2f78d0',lw=1,label='Streams'),plt.Line2D([],[],marker='o',ls='',ms=11,color='#14467c',label='Inflow 1 to 12'),plt.Line2D([],[],color='#12805c',lw=5,label='Outflow lines (normal depth)')]
a.legend(handles=H,loc='upper left',frameon=False,fontsize=11);a.set_axis_off();a.set_xlim(p.total_bounds[0]-300,p.total_bounds[2]+500);a.set_ylim(p.total_bounds[1]-300,p.total_bounds[3]+400)
fig.savefig('img/hecras_inputs.png',dpi=130,bbox_inches='tight',facecolor='w')
